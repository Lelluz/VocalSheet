; Prototipo, da compilare soltanto dopo la revisione delle licenze del pacchetto.
; ISCC /DBundleDir=C:\percorso\VocalSheetAudioProbe /DOutputDir=C:\artefatti installer.iss
#ifndef BundleDir
  #error Definire BundleDir con la cartella verificata prodotta da tools/build.py
#endif
#ifndef OutputDir
  #error Definire OutputDir fuori dal repository
#endif

[Setup]
AppId={{CB05172A-AB8F-49DB-8346-35649576CAAB}
AppName=VocalSheet Audio laboratorio
AppVersion=0.1.0
DefaultDirName={localappdata}\Programs\VocalSheet Audio Probe
DefaultGroupName=VocalSheet Audio laboratorio
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir={#OutputDir}
OutputBaseFilename=VocalSheetAudioProbe-0.1.0-windows-x64
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
UninstallDisplayIcon={app}\VocalSheet Audio.exe
CloseApplications=yes
RestartApplications=no

[Languages]
Name: "italian"; MessagesFile: "compiler:Languages\Italian.isl"

[Files]
Source: "{#BundleDir}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\VocalSheet Audio laboratorio"; Filename: "{app}\VocalSheet Audio.exe"
Name: "{group}\Disinstalla VocalSheet Audio laboratorio"; Filename: "{uninstallexe}"

[Run]
Filename: "{app}\VocalSheet Audio.exe"; Description: "Apri il laboratorio"; Flags: nowait postinstall skipifsilent unchecked

; Nessun UninstallDelete: cache modelli e risultati nel profilo sono preservati.
