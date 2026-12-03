export default {
  // The demo has its own node_modules (the lib comes from the packed tarball); do not guess the repo root.
  turbopack: { root: import.meta.dirname },
}
