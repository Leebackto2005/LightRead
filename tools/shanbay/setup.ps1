#requires -Version 7.0
param([Parameter(Mandatory)][ValidatePattern('^[a-p]{32}$')][string]$ExtensionId)
$ErrorActionPreference='Stop'
$dest=Join-Path $env:LOCALAPPDATA 'LreadShanbay'
$python=Join-Path $env:USERPROFILE '.cache\codex-runtimes\codex-primary-runtime\dependencies\python\python.exe'
if(!(Test-Path -LiteralPath $python)){throw 'Python missing'}
if(!(Test-Path -LiteralPath (Join-Path $env:LOCALAPPDATA 'EgoLite-Extensions\LightRead\exam.json'))){throw 'Link a local study book before installing the helper.'}
$name='fun.wuliaoplus.lread.shanbay'
$manifest=Join-Path $dest 'host.json'
$path="HKCU:\Software\Chromium\NativeMessagingHosts\$name"
if((Test-Path -LiteralPath $path) -and (Get-Item $path).GetValue('') -ne $manifest){throw 'Occupied host name'}
if(!(Test-Path -LiteralPath $dest)){New-Item -ItemType Directory -Path $dest |Out-Null}
if((Get-Item -LiteralPath $dest).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Linked destination'}
$wrapper=Join-Path $dest 'lread-sync.exe'
$source=@"
using System;
using System.Diagnostics;
using System.IO;
class Sync {
 static int Main(string[] args){
  if(args.Length<1 || args[0]!="chrome-extension://$ExtensionId/")return 2;
  var proc=new ProcessStartInfo(@"$python","-I -B -X utf8 host.py");
  proc.WorkingDirectory=AppDomain.CurrentDomain.BaseDirectory;
  proc.UseShellExecute=false;
  proc.CreateNoWindow=true;
  proc.RedirectStandardInput=true; proc.RedirectStandardOutput=true;
  using(var reader=new BinaryReader(Console.OpenStandardInput()))
  using(var output=new BinaryWriter(Console.OpenStandardOutput())){
   int length=reader.ReadInt32();
   if(length<=0||length>=128)return 3;
   byte[] bytes=reader.ReadBytes(length); if(bytes.Length!=length)return 4;
   using(var child=Process.Start(proc)){
    using(var writer=new BinaryWriter(child.StandardInput.BaseStream)){writer.Write(length);writer.Write(bytes);}
    child.StandardOutput.BaseStream.CopyTo(output.BaseStream);child.WaitForExit();return child.ExitCode;
   }
  }
 }
}
"@
$temp=Join-Path $dest ([guid]::NewGuid().ToString()+'.cs')
try {
 [IO.File]::WriteAllText($temp,$source)
 & "$env:windir\Microsoft.NET\Framework64\v4.0.30319\csc.exe" /nologo /target:exe "/out:$wrapper" $temp
 if($LASTEXITCODE){throw 'compile failed'}
} finally {if(Test-Path -LiteralPath $temp){Remove-Item -LiteralPath $temp}}
foreach($s in @('host.py','sync.py')){Copy-Item -LiteralPath (Join-Path $PSScriptRoot $s) -Destination $dest}
@{name=$name;description='Lread local study progress';path=$wrapper;type='stdio';allowed_origins=@("chrome-extension://$ExtensionId/")}|ConvertTo-Json|Set-Content -LiteralPath $manifest -Encoding utf8NoBOM
if(!(Test-Path -LiteralPath $path)){New-Item -Path $path -Force |Out-Null}
if((Get-Item $path).GetValue('') -and (Get-Item $path).GetValue('') -ne $manifest){throw 'Occupied host name'}
Set-Item -LiteralPath $path -Value $manifest
Write-Output 'Local reader native bridge installed. One permitted extension.'
