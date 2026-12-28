# Serves the panel on this computer only. "/" is the real panel with sign-in;
# "/preview" shows the files packed in data.js and keeps changes in the browser.
param([int]$Port = 4173)
$ErrorActionPreference = 'Stop'
$root = [IO.Path]::GetFullPath($PSScriptRoot)
$types = @{ '.html' = 'text/html; charset=utf-8'; '.css' = 'text/css; charset=utf-8'; '.js' = 'text/javascript; charset=utf-8' }
$listener = New-Object Net.HttpListener
$listener.Prefixes.Add("http://localhost:$Port/")
$listener.Start()
Write-Output "Panel ready on http://localhost:$Port/"
try {
  while ($listener.IsListening) {
    $ctx = $listener.GetContext()
    try {
      $name = [Uri]::UnescapeDataString($ctx.Request.Url.AbsolutePath).TrimStart('/')
      $preview = $name -eq 'preview'
      if (-not $name -or $preview) { $name = 'index.html' }
      $path = [IO.Path]::GetFullPath([IO.Path]::Combine($root, $name))
      $type = $types[[IO.Path]::GetExtension($path)]
      if ($type -and $path.StartsWith($root + '\') -and [IO.File]::Exists($path)) {
        $bytes = [IO.File]::ReadAllBytes($path)
        if ($preview) { $bytes = [Text.Encoding]::UTF8.GetBytes([Text.Encoding]::UTF8.GetString($bytes).Replace('<script src="store.js">', '<script src="data.js"></script><script src="store.js">')) }
        $ctx.Response.ContentType = $type
        $ctx.Response.Headers.Add('Cache-Control', 'no-store')
        $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
      } else { $ctx.Response.StatusCode = 404 }
    } catch { Write-Output "request failed: $($_.Exception.Message)" }
    finally { try { $ctx.Response.Close() } catch { } }
  }
} finally { $listener.Stop() }
