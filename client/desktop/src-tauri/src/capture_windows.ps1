$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$source = @'
using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Windows.Forms;
using System.Runtime.InteropServices;
public class PcbRegionCapture : Form {
 [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
 Bitmap desktop; Point anchor; Rectangle region; bool dragging; string destination;
 public static void Run(string path) {
  SetProcessDPIAware(); Application.EnableVisualStyles();
  using(var form=new PcbRegionCapture(path)) Application.Run(form);
 }
 PcbRegionCapture(string path) {
  destination=path; var bounds=SystemInformation.VirtualScreen;
  if((long)bounds.Width*bounds.Height>80000000) throw new Exception("屏幕尺寸过大，请使用系统截图后粘贴");
  desktop=new Bitmap(bounds.Width,bounds.Height);
  using(var g=Graphics.FromImage(desktop))g.CopyFromScreen(bounds.Location,Point.Empty,bounds.Size);
  AutoScaleMode=AutoScaleMode.None; FormBorderStyle=FormBorderStyle.None;
  StartPosition=FormStartPosition.Manual; Bounds=bounds; TopMost=true; ShowInTaskbar=false;
  DoubleBuffered=true; KeyPreview=true; Cursor=Cursors.Cross;
 }
 protected override void OnPaint(PaintEventArgs e) {
  e.Graphics.DrawImageUnscaled(desktop,0,0);
  using(var shade=new SolidBrush(Color.FromArgb(90,0,0,0)))e.Graphics.FillRectangle(shade,ClientRectangle);
  if(region.Width>0 && region.Height>0){
   e.Graphics.DrawImage(desktop,region,region,GraphicsUnit.Pixel);
   using(var pen=new Pen(Color.Red,2))e.Graphics.DrawRectangle(pen,region);
  }
  e.Graphics.DrawString("拖动选择图纸区域，松开完成；Esc 取消",SystemFonts.MessageBoxFont,Brushes.White,20,20);
 }
 protected override void OnMouseDown(MouseEventArgs e){if(e.Button!=MouseButtons.Left){Close();return;}anchor=e.Location;dragging=true;Capture=true;}
 protected override void OnMouseMove(MouseEventArgs e){if(!dragging)return;region=Rectangle.Intersect(ClientRectangle,Rectangle.FromLTRB(Math.Min(anchor.X,e.X),Math.Min(anchor.Y,e.Y),Math.Max(anchor.X,e.X),Math.Max(anchor.Y,e.Y)));Invalidate();}
 protected override void OnMouseUp(MouseEventArgs e){if(!dragging)return;dragging=false;Capture=false;if(region.Width>=4&&region.Height>=4)using(var crop=desktop.Clone(region,desktop.PixelFormat))crop.Save(destination,ImageFormat.Png);Close();}
 protected override void OnKeyDown(KeyEventArgs e){if(e.KeyCode==Keys.Escape)Close();}
 protected override void Dispose(bool disposing){if(disposing&&desktop!=null)desktop.Dispose();base.Dispose(disposing);}
}
'@
Add-Type -TypeDefinition $source -ReferencedAssemblies System.Windows.Forms,System.Drawing
[PcbRegionCapture]::Run($env:PCB_CAPTURE_PATH)
