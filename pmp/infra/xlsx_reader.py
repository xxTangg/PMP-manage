"""零外部依赖的轻量 .xlsx 多 Sheet 读写器（若环境已装 openpyxl 则自动优先使用）。"""

from __future__ import annotations

import io
import re
import zipfile
from datetime import date, datetime, timedelta
from typing import Any, Dict, List, Tuple
from xml.etree import ElementTree as ET
from xml.sax.saxutils import escape


EXCEL_EPOCH = date(1899, 12, 30)
NS_MAIN = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
NS_REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
NS_PKG_REL = "http://schemas.openxmlformats.org/package/2006/relationships"

# 内置常见日期格式 numFmtId 集合（ECMA-376 标准）
DATE_NUM_FMT_IDS = {14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 31, 36, 45, 46, 47, 50, 57, 58}


def _col_letters_to_index(col_letters: str) -> int:
    idx = 0
    for ch in col_letters.upper():
        if "A" <= ch <= "Z":
            idx = idx * 26 + (ord(ch) - ord("A") + 1)
    return max(0, idx - 1)


def _index_to_col_letters(idx: int) -> str:
    n = idx + 1
    out = []
    while n > 0:
        n, rem = divmod(n - 1, 26)
        out.append(chr(ord("A") + rem))
    return "".join(reversed(out))


def _excel_serial_to_iso(val: float) -> str:
    try:
        dt = EXCEL_EPOCH + timedelta(days=int(round(val)))
        return dt.isoformat()
    except Exception:
        return str(val)


def _is_percentage_format(code: str) -> bool:
    return "%" in re.sub(r'"[^"]*"|\\.', "", code)


def _read_via_openpyxl(data: bytes) -> Dict[str, List[List[Any]]]:
    import openpyxl  # type: ignore

    wb = openpyxl.load_workbook(io.BytesIO(data), data_only=True, read_only=True)
    result: Dict[str, List[List[Any]]] = {}
    for name in wb.sheetnames:
        ws = wb[name]
        rows: List[List[Any]] = []
        for row in ws.iter_rows():
            cleaned = []
            for item in row:
                cell = item.value
                if isinstance(cell, datetime):
                    cleaned.append(cell.date().isoformat())
                elif isinstance(cell, date):
                    cleaned.append(cell.isoformat())
                elif type(cell) in (int, float) and _is_percentage_format(item.number_format or ""):
                    cleaned.append(f"{cell * 100:.12g}%")
                else:
                    cleaned.append(cell)
            rows.append(cleaned)
        # 去除尾部全空行
        while rows and all(c is None or str(c).strip() == "" for c in rows[-1]):
            rows.pop()
        result[name] = rows
    wb.close()
    return result


def _parse_numeric_style_indices(zf: zipfile.ZipFile) -> tuple[set[int], set[int]]:
    date_styles: set[int] = set()
    percentage_styles: set[int] = set()
    if "xl/styles.xml" not in zf.namelist():
        return date_styles, percentage_styles
    try:
        root = ET.fromstring(zf.read("xl/styles.xml"))
        custom_date_fmts: set[int] = set()
        percent_formats = {9, 10}
        num_fmts = root.find(f"{{{NS_MAIN}}}numFmts")
        if num_fmts is not None:
            for nf in num_fmts.findall(f"{{{NS_MAIN}}}numFmt"):
                fid = int(nf.attrib.get("numFmtId", "-1"))
                code = (nf.attrib.get("formatCode") or "").lower()
                if any(tok in code for tok in ("yy", "mm", "dd")) and "0.00" not in code:
                    custom_date_fmts.add(fid)
                if _is_percentage_format(code):
                    percent_formats.add(fid)
        cell_xfs = root.find(f"{{{NS_MAIN}}}cellXfs")
        if cell_xfs is not None:
            for idx, xf in enumerate(cell_xfs.findall(f"{{{NS_MAIN}}}xf")):
                fid = int(xf.attrib.get("numFmtId", "0"))
                if fid in DATE_NUM_FMT_IDS or fid in custom_date_fmts:
                    date_styles.add(idx)
                if fid in percent_formats:
                    percentage_styles.add(idx)
    except Exception:
        pass
    return date_styles, percentage_styles


def _read_via_stdlib(data: bytes) -> Dict[str, List[List[Any]]]:
    with zipfile.ZipFile(io.BytesIO(data), "r") as zf:
        names_in_zip = set(zf.namelist())
        if "xl/workbook.xml" not in names_in_zip:
            raise ValueError("不是有效的 .xlsx 文件（缺少 xl/workbook.xml）")

        # 1. Shared strings
        shared_strings: List[str] = []
        if "xl/sharedStrings.xml" in names_in_zip:
            ss_root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
            for si in ss_root.findall(f"{{{NS_MAIN}}}si"):
                parts = [t.text or "" for t in si.iter(f"{{{NS_MAIN}}}t")]
                shared_strings.append("".join(parts))

        # 2. Date style indices
        date_styles, percentage_styles = _parse_numeric_style_indices(zf)

        # 3. Sheet list & targets
        rel_map: Dict[str, str] = {}
        if "xl/_rels/workbook.xml.rels" in names_in_zip:
            rel_root = ET.fromstring(zf.read("xl/_rels/workbook.xml.rels"))
            for rel in rel_root.findall(f"{{{NS_PKG_REL}}}Relationship"):
                rid = rel.attrib.get("Id", "")
                target = rel.attrib.get("Target", "").lstrip("/")
                if not target.startswith("xl/"):
                    target = "xl/" + target
                rel_map[rid] = target

        wb_root = ET.fromstring(zf.read("xl/workbook.xml"))
        sheets_el = wb_root.find(f"{{{NS_MAIN}}}sheets")
        result: Dict[str, List[List[Any]]] = {}
        if sheets_el is None:
            return result

        for sheet_el in sheets_el.findall(f"{{{NS_MAIN}}}sheet"):
            sname = sheet_el.attrib.get("name", "Sheet1")
            rid = sheet_el.attrib.get(f"{{{NS_REL}}}id", "")
            target = rel_map.get(rid, "")
            if not target or target not in names_in_zip:
                continue

            ws_root = ET.fromstring(zf.read(target))
            sheet_data = ws_root.find(f"{{{NS_MAIN}}}sheetData")
            rows: List[List[Any]] = []
            if sheet_data is None:
                result[sname] = rows
                continue

            for row_el in sheet_data.findall(f"{{{NS_MAIN}}}row"):
                row_index = int(row_el.attrib.get("r", len(rows) + 1))
                rows.extend([] for _ in range(row_index - len(rows) - 1))
                row_vals: Dict[int, Any] = {}
                max_col = -1
                for c_el in row_el.findall(f"{{{NS_MAIN}}}c"):
                    ref = c_el.attrib.get("r", "")
                    m = re.match(r"^([A-Za-z]+)", ref)
                    col_idx = _col_letters_to_index(m.group(1)) if m else (max_col + 1)
                    if col_idx > max_col:
                        max_col = col_idx

                    ctype = c_el.attrib.get("t", "")
                    style_idx = int(c_el.attrib.get("s", "-1")) if c_el.attrib.get("s", "").isdigit() else -1
                    v_el = c_el.find(f"{{{NS_MAIN}}}v")
                    val: Any = None
                    if ctype == "s" and v_el is not None and v_el.text is not None:
                        sidx = int(v_el.text)
                        val = shared_strings[sidx] if 0 <= sidx < len(shared_strings) else ""
                    elif ctype == "inlineStr":
                        is_el = c_el.find(f"{{{NS_MAIN}}}is")
                        val = "".join(t.text or "" for t in is_el.iter(f"{{{NS_MAIN}}}t")) if is_el is not None else ""
                    elif ctype == "b" and v_el is not None:
                        val = v_el.text == "1"
                    elif ctype == "str" and v_el is not None:
                        val = v_el.text or ""
                    elif v_el is not None and v_el.text is not None:
                        raw = v_el.text.strip()
                        try:
                            num = float(raw)
                            if style_idx in date_styles and 20000 <= num <= 70000:
                                val = _excel_serial_to_iso(num)
                            elif style_idx in percentage_styles:
                                val = f"{num * 100:.12g}%"
                            elif num.is_integer():
                                val = int(num)
                            else:
                                val = num
                        except ValueError:
                            val = raw
                    row_vals[col_idx] = val

                if max_col >= 0:
                    row_list = [row_vals.get(i) for i in range(max_col + 1)]
                    rows.append(row_list)
                else:
                    rows.append([])

            while rows and all(c is None or str(c).strip() == "" for c in rows[-1]):
                rows.pop()
            result[sname] = rows

    return result


def read_xlsx_bytes(data: bytes) -> Dict[str, List[List[Any]]]:
    """读取 .xlsx 二进制内容，返回 {sheet_name: [[cell, ...], ...]}。"""
    try:
        import openpyxl  # noqa: F401
        return _read_via_openpyxl(data)
    except ImportError:
        return _read_via_stdlib(data)


def write_xlsx_bytes(sheets: Dict[str, List[List[Any]]]) -> bytes:
    """生成标准 .xlsx 二进制文件（零依赖，供模板下载与端到端测试构造真实 .xlsx 样本）。"""
    buf = io.BytesIO()
    sheet_items: List[Tuple[int, str, List[List[Any]]]] = [
        (i + 1, name, rows) for i, (name, rows) in enumerate(sheets.items())
    ]

    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        overrides = "\n".join(
            f'  <Override PartName="/xl/worksheets/sheet{idx}.xml" '
            f'ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>'
            for idx, _, _ in sheet_items
        )
        zf.writestr(
            "[Content_Types].xml",
            '<?xml version="1.0" encoding="UTF-8"?>\n'
            '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">\n'
            '  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>\n'
            '  <Default Extension="xml" ContentType="application/xml"/>\n'
            '  <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>\n'
            f"{overrides}\n"
            "</Types>",
        )
        zf.writestr(
            "_rels/.rels",
            '<?xml version="1.0" encoding="UTF-8"?>\n'
            '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">\n'
            '  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>\n'
            "</Relationships>",
        )

        wb_sheets_xml = "\n".join(
            f'    <sheet name="{escape(name)}" sheetId="{idx}" r:id="rId{idx}"/>'
            for idx, name, _ in sheet_items
        )
        zf.writestr(
            "xl/workbook.xml",
            '<?xml version="1.0" encoding="UTF-8"?>\n'
            f'<workbook xmlns="{NS_MAIN}" xmlns:r="{NS_REL}">\n'
            f"  <sheets>\n{wb_sheets_xml}\n  </sheets>\n"
            "</workbook>",
        )
        wb_rels_xml = "\n".join(
            f'  <Relationship Id="rId{idx}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet{idx}.xml"/>'
            for idx, _, _ in sheet_items
        )
        zf.writestr(
            "xl/_rels/workbook.xml.rels",
            '<?xml version="1.0" encoding="UTF-8"?>\n'
            f'<Relationships xmlns="{NS_PKG_REL}">\n{wb_rels_xml}\n</Relationships>',
        )

        for idx, _, rows in sheet_items:
            row_xmls: List[str] = []
            for r_i, row in enumerate(rows, start=1):
                cells_xml: List[str] = []
                for c_i, val in enumerate(row):
                    if val is None or val == "":
                        continue
                    ref = f"{_index_to_col_letters(c_i)}{r_i}"
                    if isinstance(val, bool):
                        cells_xml.append(f'<c r="{ref}" t="b"><v>{1 if val else 0}</v></c>')
                    elif isinstance(val, (int, float)):
                        cells_xml.append(f'<c r="{ref}"><v>{val}</v></c>')
                    else:
                        cells_xml.append(f'<c r="{ref}" t="inlineStr"><is><t>{escape(str(val))}</t></is></c>')
                row_xmls.append(f'    <row r="{r_i}">{"".join(cells_xml)}</row>')
            zf.writestr(
                f"xl/worksheets/sheet{idx}.xml",
                '<?xml version="1.0" encoding="UTF-8"?>\n'
                f'<worksheet xmlns="{NS_MAIN}">\n'
                f'  <sheetData>\n' + "\n".join(row_xmls) + "\n  </sheetData>\n"
                "</worksheet>",
            )

    return buf.getvalue()
