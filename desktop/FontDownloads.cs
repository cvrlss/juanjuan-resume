using System;
using System.Collections.Generic;
using System.IO;
using System.Net.Http;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;

// Only the application chooses origins, file names and digests. A web message
// supplies one known family name. Nothing from the resume goes on the wire.
static class FontDownloads {
    static readonly Dictionary<string,string> Folders = new Dictionary<string,string> {
        {"Source Han Sans","SourceHanSansCN"}, {"Inter","Inter"}, {"TeX Gyre Termes","TeXGyreTermes"}
    };
    static readonly HttpClient Client = new HttpClient(new HttpClientHandler {
        AllowAutoRedirect=false, UseCookies=false
    });
    static string Digest(string path) {
        using(var sha=SHA256.Create())
        using(var input=File.OpenRead(path))
            return BitConverter.ToString(sha.ComputeHash(input)).Replace("-","").ToLowerInvariant();
    }

    // Progress uses file-size estimates including the accompanying licenses.
    static long Estimate(string name) {
        if(name.EndsWith(".otf"))return name.Contains("SansCN") ? 8540000 : 155000;
        return name.EndsWith(".ttf") ? 880000 : 10000;
    }

    static async Task ReadFile(string url,string file,long limit,Action<long> update) {
        using(var timeout=new CancellationTokenSource(TimeSpan.FromMinutes(3)))
        using(var response=await Client.GetAsync(url,HttpCompletionOption.ResponseHeadersRead,timeout.Token).ConfigureAwait(false)) {
            response.EnsureSuccessStatusCode();
            using(var source=await response.Content.ReadAsStreamAsync().ConfigureAwait(false))
            using(var output=new FileStream(file,FileMode.Create,FileAccess.Write,FileShare.None,65536,true))
            using(timeout.Token.Register(()=>source.Dispose())) {
                var buffer=new byte[65536];
                long total=0; int count;
                while((count=await source.ReadAsync(buffer,0,buffer.Length,timeout.Token).ConfigureAwait(false))>0) {
                    total+=count;
                    if(total>limit)throw new InvalidDataException("下载文件超过大小限制。");
                    await output.WriteAsync(buffer,0,count,timeout.Token).ConfigureAwait(false);
                    update(total);
                }
            }
        }
    }

    public static Task Install(string root,string store,string family,IProgress<int> progress) {
        string folder;
        if(!Folders.TryGetValue(family,out folder))throw new InvalidOperationException("此字体请从 Windows 字体设置安装。");
        return Task.Run(async delegate {
            var revision=File.ReadAllText(Path.Combine(root,"fonts.revision")).Trim();
            if(!System.Text.RegularExpressions.Regex.IsMatch(revision,"^[a-f0-9]{40}$"))
                throw new InvalidDataException("字体清单版本无效。");
            string prefix="fonts/"+folder+"/";
            var files=new Dictionary<string,string>();
            long size=0;
            foreach(var line in File.ReadAllLines(Path.Combine(root,"fonts.sha256"))) {
                if(line.Length<=66 || !line.Substring(66).StartsWith(prefix,StringComparison.Ordinal))continue;
                string name=line.Substring(66+prefix.Length);
                if(!System.Text.RegularExpressions.Regex.IsMatch(name,@"^[a-zA-Z0-9.-]+\.(otf|ttf|txt)$"))
                    throw new InvalidDataException("字体清单文件名无效。");
                files.Add(name,line.Substring(0,64));
                size+=Estimate(name);
            }
            if(files.Count<2)throw new InvalidDataException("字体清单不完整。");
            var cache=Path.Combine(store,"Fonts");
            var target=Path.Combine(cache,folder);
            var temp=Path.Combine(cache,"incoming-"+Guid.NewGuid().ToString("N"));
            Directory.CreateDirectory(temp);
            try {
                long completed=0;
                int previous=-1;
                var origins=new []{
                    "https://cdn.jsdelivr.net/gh/auberginewly/aubergine-resume-typst@"+revision+"/",
                    "https://raw.githubusercontent.com/auberginewly/aubergine-resume-typst/"+revision+"/"
                };
                foreach(var pair in files) {
                    var path=Path.Combine(temp,pair.Key);
                    var prior=Path.Combine(target,pair.Key);
                    long estimate=Estimate(pair.Key);
                    if(File.Exists(prior) && Digest(prior)==pair.Value) {
                        File.Copy(prior,path);
                    } else {
                        bool verified=false;
                        for(int i=0;i<origins.Length;i++){
                            try {
                                await ReadFile(origins[i]+prefix+pair.Key,path,estimate*2+65536,bytes=>{
                                    int pct=(int)Math.Min(99,(completed+Math.Min(estimate,bytes))*100/size);
                                    if(pct>previous){previous=pct;progress.Report(pct);}
                                });
                                if(Digest(path)==pair.Value){verified=true;break;}
                            } catch(Exception ex) {
                                if(!(ex is IOException || ex is HttpRequestException || ex is OperationCanceledException ||
                                     ex is ObjectDisposedException || ex is InvalidDataException))throw;
                            }
                        }
                        if(!verified)throw new IOException("字体下载或校验失败，请检查网络后重试。");
                    }
                    completed+=estimate;
                }
                // The engine ignores incomplete sets. Never replace a working
                // file before its replacement and the rest of the set verify.
                if(!Directory.Exists(target))Directory.Move(temp,target);
                else foreach(string name in files.Keys) {
                    string dest=Path.Combine(target,name),source=Path.Combine(temp,name);
                    if(File.Exists(dest))File.Replace(source,dest,null);else File.Move(source,dest);
                }
                progress.Report(100);
            } finally {
                if(Directory.Exists(temp))Directory.Delete(temp,true);
            }
        });
    }
}
