import React from 'react'
import { createRoot, type Root } from 'react-dom/client'
import './styles.css'
import { ProcessMapApp } from './ProcessMapApp'
import type { CatalogData } from './types'

const roots = new WeakMap<HTMLElement, Root>()

export function mountProcessMap(container: HTMLElement, catalog: CatalogData) {
  let root = roots.get(container)
  if (!root) {
    root = createRoot(container)
    roots.set(container, root)
  }
  root.render(React.createElement(ProcessMapApp, { catalog }))
}

export function unmountProcessMap(container: HTMLElement) {
  const root = roots.get(container)
  if (root) {
    root.unmount()
    roots.delete(container)
  }
}
