using System;
using System.Drawing;
using System.Drawing.Imaging;
using System.Windows.Forms;
using System.Runtime.InteropServices;
public class PcbRegionCapture : Form {
 [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
 Bitmap desktop; Point anchor; Rectangle region; bool dragging; Bitmap result;
 [DllImport("dwmapi.dll")] static extern int DwmFlush();
 [STAThread]
 static int Main() {
  try {
   SetProcessDPIAware();
   Application.SetUnhandledExceptionMode(UnhandledExceptionMode.ThrowException);
   using(var input=Console.OpenStandardInput())
   using(var output=new System.IO.BinaryWriter(Console.OpenStandardOutput())) {
    while(true)using(var form=new PcbRegionCapture()){
     // Warm up WinForms without reading the screen. EOF means the client exited.
     // Delay native window creation until a capture is requested.
     if(input.ReadByte()!=1)return 0;
     form.TakeFrame();
     form.ShowDialog();
     if(form.result==null)output.Write(0);
     else using(form.result)using(var data=new System.IO.MemoryStream()){
      form.result.Save(data,ImageFormat.Png);
      if(data.Length>24*1024*1024)throw new Exception("截图超过 24 MB，请缩小选区");
      output.Write((int)data.Length);
      data.WriteTo(output.BaseStream);
     }
     output.Flush();
    }
   }
  } catch(Exception e) {
   using(var writer=new System.IO.StreamWriter(Console.OpenStandardError(),new System.Text.UTF8Encoding(false))) writer.Write(e.Message);
   return 1;
  }
 }
 PcbRegionCapture() {
  AutoScaleMode=AutoScaleMode.None; FormBorderStyle=FormBorderStyle.None;
  StartPosition=FormStartPosition.Manual; TopMost=true; ShowInTaskbar=false;
  DoubleBuffered=true; KeyPreview=true; Cursor=Cursors.Cross;
 }
 void TakeFrame() {
  DwmFlush();
  var bounds=SystemInformation.VirtualScreen;
  if((long)bounds.Width*bounds.Height>80000000) throw new Exception("屏幕尺寸过大，请使用系统截图后粘贴");
  desktop=new Bitmap(bounds.Width,bounds.Height);
  using(var g=Graphics.FromImage(desktop))g.CopyFromScreen(bounds.Location,Point.Empty,bounds.Size);
  Bounds=bounds;
 }
 protected override void OnShown(EventArgs e){base.OnShown(e);Activate();}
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
 protected override void OnMouseMove(MouseEventArgs e){if(!dragging)return;var before=region;region=Rectangle.Intersect(ClientRectangle,Rectangle.FromLTRB(Math.Min(anchor.X,e.X),Math.Min(anchor.Y,e.Y),Math.Max(anchor.X,e.X),Math.Max(anchor.Y,e.Y)));Invalidate(Rectangle.Inflate(Rectangle.Union(before,region),3,3));}
 protected override void OnMouseUp(MouseEventArgs e){if(!dragging)return;OnMouseMove(e);dragging=false;Capture=false;if(region.Width>=4&&region.Height>=4){if((long)region.Width*region.Height>24000000)throw new Exception("选区超过 2400 万像素");result=desktop.Clone(region,desktop.PixelFormat);}Close();}
 protected override void OnKeyDown(KeyEventArgs e){if(e.KeyCode==Keys.Escape)Close();}
 protected override void Dispose(bool disposing){if(disposing&&desktop!=null)desktop.Dispose();base.Dispose(disposing);}
}
