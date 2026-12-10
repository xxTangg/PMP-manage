"""Shared identity for contractual payment nodes across imports, accounting and evidence."""

from hashlib import sha256


def payment_node_key(node):
    given = str(node.get("id") or "").strip()
    if given:
        return given
    parts = (str(node.get(key) or "").strip() for key in ("contract_no", "name"))
    return sha256("\0".join(parts).encode()).hexdigest()[:20]


milestone_key = payment_node_key


def find_payment_node(nodes, reference, contract_no=""):
    if not reference:
        return None
    scoped = [n for n in nodes if not contract_no or n.get("contract_no") == contract_no]
    by_id = [n for n in scoped if payment_node_key(n) == reference]
    candidates = by_id or [n for n in scoped if n.get("name") == reference]
    return candidates[0] if len(candidates) == 1 else None


def payment_node_links(links, nodes):
    valid = {payment_node_key(node) for node in nodes}
    return {
        (link.src_type, str(link.src_id)): str(link.dst_id)
        for link in sorted(links, key=lambda item: item.id or 0)
        if link.rel_type == "maps_to" and link.dst_type == "payment_node"
        and link.link_kind == "hard_dependency" and str(link.dst_id) in valid
    }


def identify_plan_nodes(rows):
    used = set()
    result = []
    for row in rows:
        key = payment_node_key(row)
        distinct = key
        sequence = 1
        while distinct in used:
            sequence += 1
            distinct = f"{key}-{sequence}"
        used.add(distinct)
        result.append({**row, "id": distinct})
    return result
