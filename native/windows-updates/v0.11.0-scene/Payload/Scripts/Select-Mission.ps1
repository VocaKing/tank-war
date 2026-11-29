$ErrorActionPreference='Stop'
$Root=Split-Path -Parent $PSScriptRoot
$Fleet=Join-Path $Root 'Content\Prototype\WebFleet'
$Data=Get-Content -Raw (Join-Path $Fleet 'catalog.json') | ConvertFrom-Json
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$form=New-Object Windows.Forms.Form
$form.Text='STEEL FRONT | Mission selection';$form.Width=640;$form.Height=452;$form.StartPosition='CenterScreen'
function Label($Text,$Y) {$l=New-Object Windows.Forms.Label;$l.Text=$Text;$l.Location=New-Object Drawing.Point(20,$Y);$l.Size=New-Object Drawing.Size(585,24);$form.Controls.Add($l)}
function Combo($Y) {$c=New-Object Windows.Forms.ComboBox;$c.Location=New-Object Drawing.Point(20,$Y);$c.Size=New-Object Drawing.Size(580,28);$c.DropDownStyle='DropDownList';$form.Controls.Add($c);return $c}
Label 'VEHICLE | Imported models only can deploy' 20
$vehicles=Combo 47;$ids=@();$ready=@()
foreach($t in $Data.tanks){$ok=($t.id -eq 'sherman') -or (Test-Path (Join-Path $Fleet ($t.id+'.sfveh')));$ids+= $t.id;$ready+=$ok;[void]$vehicles.Items.Add(('{0} | {1} | {2}' -f $t.name,$t.cls,$(if($ok){'Ready'}else{'Import required'})))}
$vehicles.SelectedIndex=[array]::IndexOf($ids,'sherman')
Label 'MAP | Normandy is included; other maps require import' 82
$maps=Combo 109;$mapIds=@('normandy','village','forest','desert');foreach($m in $mapIds){$ok=($m -eq 'normandy') -or (Test-Path (Join-Path $Fleet ($m+'.sfmap')));[void]$maps.Items.Add(('{0} | {1}' -f $m,$(if($ok){'Ready'}else{'Import required'})))};$maps.SelectedIndex=0
Label 'WEATHER' 145;$weather=Combo 172;[void]$weather.Items.Add('clear');[void]$weather.Items.Add('overcast');[void]$weather.Items.Add('wet');$weather.SelectedIndex=0
Label 'RENDER QUALITY' 207
$render=Combo 234;$render.Items.AddRange(@('Performance','Balanced','Quality'));$render.SelectedIndex=1
$practice=New-Object Windows.Forms.CheckBox;$practice.Text='Practice range';$practice.Location=New-Object Drawing.Point(20,276);$practice.Width=190;$form.Controls.Add($practice)
$button=New-Object Windows.Forms.Button;$button.Text='DEPLOY';$button.Location=New-Object Drawing.Point(20,323);$button.Size=New-Object Drawing.Size(580,42);$form.Controls.Add($button)
$button.Add_Click({$map=$mapIds[$maps.SelectedIndex];if($vehicles.SelectedIndex -lt 0 -or !$ready[$vehicles.SelectedIndex] -or ($map -ne 'normandy' -and !(Test-Path (Join-Path $Fleet ($map+'.sfmap'))))){[void][Windows.Forms.MessageBox]::Show('Run Import-WebFleet.cmd first.');return};$form.Tag=@{Tank=$ids[$vehicles.SelectedIndex];Map=$map;Weather=$weather.SelectedItem;Practice=$practice.Checked;RenderProfile=$render.SelectedItem};$form.DialogResult='OK';$form.Close()})
if($form.ShowDialog() -eq 'OK'){$opts=$form.Tag;& (Join-Path $PSScriptRoot 'Play-Windows.ps1') @opts}
