import { findCommand, runCommand } from "./conversations/command.js";

// The usual window of Windows, which PowerShell does not offer by itself. Its invisible owner keeps it above the browser.
const windowsScript = `
$ErrorActionPreference = 'Stop'
[Console]::OutputEncoding = New-Object Text.UTF8Encoding $false
Add-Type -AssemblyName System.Windows.Forms
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
[ComImport, Guid("43826D1E-E718-42EE-BC55-A1E261C37BFE"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IShellItem { void BindToHandler(); void GetParent(); void GetDisplayName(uint form, [MarshalAs(UnmanagedType.LPWStr)] out string name); }
[ComImport, Guid("42F85136-DB7E-439C-85F1-E4075D135FC8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
interface IFileDialog {
  [PreserveSig] int Show(IntPtr owner);
  void SetFileTypes(); void SetFileTypeIndex(); void GetFileTypeIndex(); void Advise(); void Unadvise();
  void SetOptions(uint options); void GetOptions(out uint options);
  void SetDefaultFolder(); void SetFolder(); void GetFolder(); void GetCurrentSelection(); void SetFileName(); void GetFileName();
  void SetTitle(); void SetOkButtonLabel(); void SetFileNameLabel(); void GetResult(out IShellItem item);
}
public static class FolderPicker {
  public static string Pick(IntPtr owner) {
    var dialog = (IFileDialog)Activator.CreateInstance(Type.GetTypeFromCLSID(new Guid("DC1C5A9C-E88A-4DDE-A5A1-60F82A20AEF7")));
    uint options; dialog.GetOptions(out options); dialog.SetOptions(options | 0x20 | 0x40);
    int result = dialog.Show(owner);
    if (result == unchecked((int)0x800704C7)) return "";
    Marshal.ThrowExceptionForHR(result);
    IShellItem item; dialog.GetResult(out item);
    string path; item.GetDisplayName(0x80058000, out path); return path;
  }
}
'@
$owner = New-Object Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false; Opacity = 0; StartPosition = 'CenterScreen'; FormBorderStyle = 'None' }
$owner.Show(); $owner.Activate()
[Console]::Out.Write([FolderPicker]::Pick($owner.Handle))
$owner.Close()
`;

const pickers: Partial<Record<NodeJS.Platform, { command: string; args: string[] }>> = {
  win32: { command: "powershell", args: ["-NoProfile", "-NonInteractive", "-STA", "-EncodedCommand", Buffer.from(windowsScript, "utf16le").toString("base64")] },
  darwin: { command: "osascript", args: ["-e", "try", "-e", "POSIX path of (choose folder)", "-e", "on error number -128", "-e", "return \"\"", "-e", "end try"] },
  linux: { command: "zenity", args: ["--file-selection", "--directory"] },
};

/** Lets the user choose a folder in the window of their system: a page never learns its path. Empty when they give up. */
export const pickFolder = async (signal: AbortSignal) => {
  const picker = pickers[process.platform];
  const command = picker && findCommand(picker.command);
  if (!command) throw new Error("No folder window on this system");
  try {
    return (await runCommand(command, picker.args, { signal, timeoutMs: 10 * 60_000 })).trim();
  } catch (error) {
    // Zenity says it this way when the user gives up.
    if (process.platform === "linux" && error instanceof Error && error.message.endsWith("code 1")) return "";
    throw error;
  }
};
