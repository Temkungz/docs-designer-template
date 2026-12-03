'use client'

import { DocsDesigner, type DocsDesignerHandle, type DocsDesignerProps } from 'docs-designer-template/react'
import type { MutableRefObject } from 'react'

// Loaded only in the browser (see Editor.tsx). Receives the ref as a normal prop because next/dynamic drops `ref`.
export default function DesignerClient({ handleRef, ...props }: DocsDesignerProps & { handleRef: MutableRefObject<DocsDesignerHandle | null> }) {
  return <DocsDesigner ref={handleRef} {...props} />
}
