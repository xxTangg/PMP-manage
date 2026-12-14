import React from 'react'
import { createRoot, type Root } from 'react-dom/client'
import './styles.css'
import { ProcessMapApp } from './ProcessMapApp'
import type { CatalogData } from './types'

export interface ProcessMapMountOptions {
  embeddedProjectId?: number | null
  focusActivityCode?: string | null
  initialMode?: 'network' | 'flow' | 'objects'
  compactHeight?: number
}

const roots = new WeakMap<HTMLElement, Root>()

export function mountProcessMap(
  container: HTMLElement,
  catalog: CatalogData,
  options?: ProcessMapMountOptions
) {
  let root = roots.get(container)
  if (!root) {
    root = createRoot(container)
    roots.set(container, root)
  }
  root.render(
    React.createElement(ProcessMapApp, {
      catalog,
      embeddedProjectId: options?.embeddedProjectId ?? null,
      focusActivityCode: options?.focusActivityCode ?? null,
      initialMode: options?.initialMode,
      compactHeight: options?.compactHeight,
    })
  )
}

export function unmountProcessMap(container: HTMLElement) {
  const root = roots.get(container)
  if (root) {
    root.unmount()
    roots.delete(container)
  }
}
