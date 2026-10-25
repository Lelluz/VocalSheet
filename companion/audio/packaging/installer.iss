; Prototipo, da compilare soltanto dopo la revisione delle licenze del pacchetto.
; ISCC /DBundleDir=C:\percorso\VocalSheetAudioProbe /DOutputDir=C:\artefatti installer.iss
#ifndef BundleDir
  #error Definire BundleDir con la cartella verificata prodotta da tools/build.py
#endif
#include AddBackslash(BundleDir) + "component-version.iss"
#ifndef OutputDir
  #error Definire OutputDir fuori dal repository
#endif

[Setup]
AppId={{CB05172A-AB8F-49DB-8346-35649576CAAB}
AppName=VocalSheet Audio sviluppo locale
AppVersion={#ComponentVersion}
DefaultDirName={localappdata}\Programs\VocalSheet Audio Probe
DefaultGroupName=VocalSheet Audio
AllowNoIcons=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir={#OutputDir}
OutputBaseFilename=VocalSheetAudio-dev-{#ComponentVersion}-windows-x64
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayIcon={app}\VocalSheet Audio.exe
LicenseFile={#BundleDir}\LICENSE.txt
CloseApplications=yes
RestartApplications=no

[Languages]
Name: "italian"; MessagesFile: "compiler:Languages\Italian.isl"

[Files]
Source: "{#BundleDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\VocalSheet Audio"; Filename: "{app}\VocalSheet Audio.exe"; Parameters: "serve"
Name: "{group}\Disinstalla VocalSheet Audio"; Filename: "{uninstallexe}"

[InstallDelete]
; Rimuove solo il precedente collegamento del laboratorio, senza toccare cache o risultati.
Type: files; Name: "{group}\VocalSheet Audio laboratorio.lnk"

[Run]
Filename: "{app}\VocalSheet Audio.exe"; Parameters: "serve"; Description: "Apri VocalSheet Audio"; Flags: nowait postinstall skipifsilent unchecked

; Nessun UninstallDelete: cache modelli e risultati nel profilo sono preservati.
