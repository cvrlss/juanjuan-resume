using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Reflection;
using System.Windows.Forms;
using System.Threading;
[assembly: System.Reflection.AssemblyTitle("卷卷简历")]
[assembly: System.Reflection.AssemblyProduct("卷卷简历")]
[assembly: System.Reflection.AssemblyVersion("1.0.0.0")]
[assembly: System.Reflection.AssemblyFileVersion("1.0.0.0")]
[assembly: System.Reflection.AssemblyInformationalVersion("1.0")]

class Launch {
    [STAThread] static void Main(){
        try{
            string parent=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"MingResume");
            string version=Path.Combine(parent,"build-PACKAGE_HASH");
            Directory.CreateDirectory(parent);
            using(var guard=new Mutex(false,"Local\\MingResumeInstall")){
                try{guard.WaitOne();}catch(AbandonedMutexException){}
                try{
                    if(!Directory.Exists(version)){
                        string tmp=Path.Combine(parent,Guid.NewGuid().ToString("N"));
                        Directory.CreateDirectory(tmp);
                        using(var stream=Assembly.GetExecutingAssembly().GetManifestResourceStream("studio.zip"))
                        using(var zip=new ZipArchive(stream,ZipArchiveMode.Read)){
                            zip.ExtractToDirectory(tmp);
                        }
                        Directory.Move(tmp,version);
                    }
                }finally{guard.ReleaseMutex();}
            }
            Process.Start(new ProcessStartInfo(Path.Combine(version,"Studio.exe")){WorkingDirectory=version,UseShellExecute=false});
        }catch(Exception ex){MessageBox.Show(ex.Message,"卷卷简历启动失败");}
    }
}
