using System;
using System.IO;
using System.Text;
using System.Drawing;
using System.Windows.Forms;
using System.Diagnostics;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: System.Reflection.AssemblyTitle("卷卷简历")]
[assembly: System.Reflection.AssemblyProduct("卷卷简历")]
[assembly: System.Reflection.AssemblyVersion("1.0.0.0")]
[assembly: System.Reflection.AssemblyFileVersion("1.0.0.0")]
[assembly: System.Reflection.AssemblyInformationalVersion("1.0")]

class Studio:Form {
    static readonly string Root=AppDomain.CurrentDomain.BaseDirectory;
    static readonly string Store=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"MingResume","User");
    bool allowClose=false, closing=false;
    static readonly Encoding Utf=new UTF8Encoding(false);
    readonly JavaScriptSerializer json=new JavaScriptSerializer{MaxJsonLength=100000000};
    readonly WebView2 view=new WebView2{Dock=DockStyle.Fill};
    readonly SemaphoreSlim gate=new SemaphoreSlim(1,1);
    Process worker;
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    [STAThread] static void Main(){
        SetProcessDPIAware();
        Application.EnableVisualStyles();
        using(var mutex=new Mutex(false,"Local\\MingResumeEditor_v1")){
            try{if(!mutex.WaitOne(0)){MessageBox.Show("卷卷简历已打开，请切换到原窗口。");return;}}catch(AbandonedMutexException){}
            Directory.CreateDirectory(Store);
            Application.Run(new Studio());
        }
    }
    Studio(){
        Text="卷卷简历  ·  1.0";Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        AutoScaleMode=AutoScaleMode.Dpi;StartPosition=FormStartPosition.CenterScreen;Size=new Size(1440,960);
        MinimumSize=new Size(850,590);WindowState=FormWindowState.Maximized;
        Controls.Add(view);
        Shown+=async delegate{
            try{
                var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(Store,"View"));
                await view.EnsureCoreWebView2Async(env);
                var core=view.CoreWebView2;
                core.Settings.AreDefaultContextMenusEnabled=false;
                core.Settings.AreDevToolsEnabled=false;
                core.Settings.IsZoomControlEnabled=false;
                core.Settings.AreBrowserAcceleratorKeysEnabled=false;
                core.NewWindowRequested+=(s,e)=>{e.Handled=true;};
                var local=new Uri(Path.Combine(Root,"ui","index.html")).AbsoluteUri;
                core.Settings.IsStatusBarEnabled=false;
                core.NavigationStarting+=(s,e)=>{if(e.Uri!=local)e.Cancel=true;};
                core.WebMessageReceived+=Receive;
                core.Navigate(local);
            }catch(Exception e){MessageBox.Show("窗口启动失败。请检查 Microsoft Edge WebView2 运行时。\n"+e.Message);Close();}
        };
        FormClosing+=ClosingEditor;
        FormClosed+=delegate{StopEngine();};
    }
    async void ClosingEditor(object sender,FormClosingEventArgs e){
        if(allowClose || view.CoreWebView2==null)return;
        e.Cancel=true;
        if(closing)return;
        closing=true;
        try{
            var available=await view.CoreWebView2.ExecuteScriptAsync("typeof window.beforeClose==='function'");
            if(available=="true"){
                view.CoreWebView2.PostWebMessageAsJson("{\"closing\":true}");
                return;
            }
        }catch{}
        allowClose=true;
        BeginInvoke((Action)Close);
    }
    void StopEngine(){
        if(worker==null)return;
        try{worker.StandardInput.Close();}catch{}
        worker.Dispose();worker=null;
    }
    async Task<string> Request(string raw){
        await gate.WaitAsync();
        try{
            if(worker==null||worker.HasExited){
                StopEngine();
                var start=new ProcessStartInfo(Path.Combine(Root,"resume-engine.exe"),"\""+Store+"\""){
                    WorkingDirectory=Root,UseShellExecute=false,CreateNoWindow=true,RedirectStandardInput=true,RedirectStandardOutput=true,StandardOutputEncoding=Utf
                };
                worker=Process.Start(start);
            }
            byte[] bytes=Utf.GetBytes(raw+"\n");
            await worker.StandardInput.BaseStream.WriteAsync(bytes,0,bytes.Length);
            await worker.StandardInput.BaseStream.FlushAsync();
            var line=await worker.StandardOutput.ReadLineAsync();
            if(line==null)throw new IOException("排版引擎已退出，请重新预览。");
            return line;
        }catch{StopEngine();throw;}finally{gate.Release();}
    }
    static void Write(string path,byte[] value){
        string tmp=path+"."+Guid.NewGuid().ToString("N")+".tmp";
        try{
            File.WriteAllBytes(tmp,value);
            if(File.Exists(path))File.Replace(tmp,path,null);else File.Move(tmp,path);
        }finally{if(File.Exists(tmp))File.Delete(tmp);}
    }
    void Notify(object value){if(!IsDisposed)view.CoreWebView2.PostWebMessageAsJson(json.Serialize(value));}
    async void Receive(object sender,CoreWebView2WebMessageReceivedEventArgs evt){
        int id=0;
        try{
            string raw=evt.WebMessageAsJson;
            var req=json.Deserialize<Dictionary<string,object>>(raw);
            id=(int)req["id"];
            string cmd=(string)req["action"];
            if(cmd=="closeReady"){
                closing=false;
                if((bool)req["ok"]){
                    allowClose=true;
                    BeginInvoke((Action)Close);
                }
                return;
            }
            if(cmd=="getFont"){
                var family=(string)req["family"];
                var progress=new Progress<int>(n=>Notify(new{fontProgress=family,percent=n}));
                await FontDownloads.Install(Root,Store,family,progress);
                Notify(new{id,result=new{ok=true}});
                return;
            }
            if(cmd=="systemFonts"){
                Process.Start(new ProcessStartInfo("ms-settings:fonts"){UseShellExecute=true});
                Notify(new{id,result=new{ok=true}});
                return;
            }
            if(cmd=="open"){
                using(var d=new OpenFileDialog{Title="卷卷简历 · 导入工程",Filter="简历工程 (*.json)|*.json"}){
                    if(d.ShowDialog(this)!=DialogResult.OK){Notify(new{id,canceled=true});return;}
                    if(new FileInfo(d.FileName).Length>33554432)throw new Exception("工程文件过大。");
                    Notify(new{id,content=File.ReadAllText(d.FileName,Utf)});return;
                }
            }
            if(cmd=="save"||cmd=="export"){
                bool pdf=cmd=="export";
                string name=(string)req["name"];if(name.Length>96)name=name.Substring(0,96);
                foreach(char ch in Path.GetInvalidFileNameChars())name=name.Replace(ch,'_');
                byte[] bytes;
                if(pdf){
                    var reply=json.Deserialize<Dictionary<string,object>>(await Request(raw));
                    if(reply.ContainsKey("error"))throw new Exception((string)reply["error"]);
                    bytes=Convert.FromBase64String((string)reply["pdf"]);
                }else {
                    bytes=Utf.GetBytes(json.Serialize(req["state"]));
                    if(bytes.Length>33554432)throw new Exception("工程超过 32 MB，请缩小图片。");
                }
                using(var d=new SaveFileDialog{Title=pdf?"卷卷简历 · 导出 PDF":"卷卷简历 · 保存工程",FileName=name+(pdf?".pdf":".json"),Filter=pdf?"PDF 文件|*.pdf":"简历工程|*.json",OverwritePrompt=true}){
                    if(d.ShowDialog(this)!=DialogResult.OK){Notify(new{id,canceled=true});return;}
                    Write(d.FileName,bytes);Notify(new{id,file=d.FileName});return;
                }
            }
            {
                var result=await Request(raw);
                if(!IsDisposed)view.CoreWebView2.PostWebMessageAsJson("{\"id\":"+id+",\"result\":"+result+"}");
            }
        }catch(Exception ex){Notify(new{id,error=ex.Message});}
    }
}
