param([Parameter(Mandatory)][string]$Source)
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Drawing
$image=[Drawing.Image]::FromFile((Resolve-Path -LiteralPath $Source).Path)
$stream=[IO.MemoryStream]::new()
$ico=[IO.BinaryWriter]::new($stream)
$sizes=16,20,24,32,40,48,64,96,128,256
try {
  if ($image.RawFormat.Guid -ne [Drawing.Imaging.ImageFormat]::Png.Guid) { throw 'Expected PNG' }
  $ico.Write([uint16]0)
  $ico.Write([uint16]1)
  $ico.Write([uint16]$sizes.Count)
  $offset=6+16*$sizes.Count
  foreach ($n in $sizes) {
    $canvas=[Drawing.Bitmap]::new($n,$n,[Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g=[Drawing.Graphics]::FromImage($canvas)
    $png=[IO.MemoryStream]::new()
    try {
      $g.InterpolationMode='HighQualityBicubic'
      $g.PixelOffsetMode='HighQuality'
      $ratio=$n/[Math]::Max($image.Width,$image.Height)
      $w=$image.Width*$ratio
      $h=$image.Height*$ratio
      $g.DrawImage($image,[Drawing.RectangleF]::new(($n-$w)/2,($n-$h)/2,$w,$h))
      $canvas.Save($png,[Drawing.Imaging.ImageFormat]::Png)
      $ico.Write([byte]($n%256))
      $ico.Write([byte]($n%256))
      $ico.Write([uint16]0)
      $ico.Write([uint16]1)
      $ico.Write([uint16]32)
      $ico.Write([uint32]$png.Length)
      $ico.Write([uint32]$offset)
      $next=$stream.Position
      $stream.Position=$offset
      $ico.Write($png.ToArray())
      $offset=$stream.Position
      $stream.Position=$next
    } finally { $png.Dispose(); $g.Dispose(); $canvas.Dispose() }
  }
  [IO.File]::WriteAllBytes("$PSScriptRoot/../desktop/icons/local.ico",$stream.ToArray())
} finally { $image.Dispose(); $ico.Dispose(); $stream.Dispose() }
