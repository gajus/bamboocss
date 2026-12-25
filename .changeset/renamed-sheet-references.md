---
'@bamboocss/vite': patch
---

Fix a stylesheet that a framework's own manifest kept naming after the build renamed it. A style only server code uses
can give the client's stylesheet a rule back, and with it a new name. References in files the bundler reports were
rewritten, but React Router writes its browser manifest to disk itself, and that one named a file that was gone. The
output directories are now searched for such files, and the subresource integrity of each script rewritten is updated.
