# Packs the repo's Markdown files, plus the sample chats, into data.js for the local preview.
param([Parameter(Mandatory)][string]$Repo, [Parameter(Mandatory)][string]$Panel)
$ErrorActionPreference = 'Stop'
$utf8 = New-Object Text.UTF8Encoding($false)
$files = [ordered]@{}
Get-ChildItem $Repo -Recurse -File -Filter *.md | Sort-Object FullName | ForEach-Object {
  $files[$_.FullName.Substring($Repo.Length + 1).Replace('\', '/')] = [IO.File]::ReadAllText($_.FullName, $utf8).Replace("`r`n", "`n")
}
Get-ChildItem (Join-Path $Panel 'samples') -File -Filter *.md | ForEach-Object {
  $files["projects/ai-era-skills/ideas/lindy-reel/chats/$($_.Name)"] = [IO.File]::ReadAllText($_.FullName, $utf8).Replace("`r`n", "`n")
}
$json = ConvertTo-Json -InputObject $files -Compress
[IO.File]::WriteAllText((Join-Path $Panel 'data.js'), "window.CC_FILES = $json;`n", $utf8)
"files packed: $($files.Count)"
