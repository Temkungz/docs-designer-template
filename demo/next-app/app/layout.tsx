export const metadata = { title: 'docs-designer-template demo', icons: { icon: 'data:,' } }

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
