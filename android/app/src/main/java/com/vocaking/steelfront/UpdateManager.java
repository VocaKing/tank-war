package com.vocaking.steelfront;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.ProgressDialog;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.provider.Settings;
import androidx.core.content.FileProvider;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** Optional update channel. No web content or arbitrary download URLs are accepted. */
final class UpdateManager {
    static final int INSTALL_PERMISSION=714;
    private static final String API="https://api.github.com/repos/VocaKing/tank-war/releases?per_page=50";
    private static final String BASE="https://github.com/VocaKing/tank-war/releases/download/";
    private static final String APK="SteelFront-Android.apk";
    private static final long MAX=600L*1024*1024;
    private final Activity a;
    private final ExecutorService worker=Executors.newSingleThreadExecutor();
    private volatile boolean closed,cancel;
    private boolean busy;
    private File verified;
    private ProgressDialog progress;
    UpdateManager(Activity activity){a=activity;}
    private void ui(Runnable r){a.runOnUiThread(()->{if(!closed&&!a.isFinishing()&&!a.isDestroyed())r.run();});}
    private long version(PackageInfo p){return android.os.Build.VERSION.SDK_INT>=28?p.getLongVersionCode():p.versionCode;}
    private long installed() throws Exception{return version(a.getPackageManager().getPackageInfo(a.getPackageName(),0));}
    private static final class Release{
        long code,size;String tag,name,notes,sha;
    }
    private static boolean allowed(URL u,boolean api){
        if(!"https".equals(u.getProtocol())||u.getUserInfo()!=null||(u.getPort()!=-1&&u.getPort()!=443))return false;
        String host=u.getHost().toLowerCase(Locale.ROOT);
        if(api)return host.equals("api.github.com")&&u.getPath().equals("/repos/VocaKing/tank-war/releases");
        return (host.equals("github.com")&&u.getPath().startsWith("/VocaKing/tank-war/releases/download/"))
            || host.equals("release-assets.githubusercontent.com")||host.equals("objects.githubusercontent.com");
    }
    private HttpURLConnection open(String address,boolean api) throws Exception{
        URL u=new URL(address);
        for(int i=0;i<6;i++){
            if(!allowed(u,api))throw new IOException("Unexpected update host");
            HttpURLConnection c=(HttpURLConnection)u.openConnection();
            c.setConnectTimeout(12000);c.setReadTimeout(25000);c.setInstanceFollowRedirects(false);
            c.setRequestProperty("User-Agent","SteelFront-Android-Updater");
            if(api)c.setRequestProperty("Accept","application/vnd.github+json");
            int status=c.getResponseCode();
            if(status>=300&&status<400){
                String next=c.getHeaderField("Location");c.disconnect();
                if(next==null)throw new IOException("Missing redirect");
                u=new URL(u,next);continue;
            }
            if(status!=200){c.disconnect();throw new IOException("Update server HTTP "+status);}
            return c;
        }
        throw new IOException("Too many redirects");
    }
    private String readJson() throws Exception{
        HttpURLConnection c=open(API,true);
        try(InputStream in=c.getInputStream();ByteArrayOutputStream b=new ByteArrayOutputStream()){
            byte[] buf=new byte[8192];int n;
            while((n=in.read(buf))!=-1){if(b.size()+n>3*1024*1024)throw new IOException("Release list too large");b.write(buf,0,n);}
            return b.toString(StandardCharsets.UTF_8.name());
        }finally{c.disconnect();}
    }
    private Release find() throws Exception{
        long current=installed();
        JSONArray arr=new JSONArray(readJson());Release best=null;
        for(int i=0;i<arr.length();i++){
            JSONObject rel=arr.getJSONObject(i);
            if(rel.optBoolean("draft"))continue;
            String tag=rel.optString("tag_name");
            if(!tag.matches("android-v[1-9][0-9]{0,9}"))continue;
            long code=Long.parseLong(tag.substring(9));
            if(code<=current||(best!=null&&code<=best.code))continue;
            JSONArray assets=rel.optJSONArray("assets");if(assets==null)continue;
            for(int j=0;j<assets.length();j++){
                JSONObject f=assets.getJSONObject(j);
                if(!APK.equals(f.optString("name"))||!"uploaded".equals(f.optString("state")))continue;
                String digest=f.optString("digest");
                long size=f.optLong("size");
                if(!digest.matches("sha256:[0-9a-fA-F]{64}")||size<=0||size>MAX)continue;
                if(!(BASE+tag+"/"+APK).equals(f.optString("browser_download_url")))continue;
                best=new Release();best.code=code;best.tag=tag;best.size=size;best.sha=digest.substring(7).toLowerCase(Locale.ROOT);
                best.name=rel.optString("name",tag);best.notes=rel.optString("body","");
                if(best.notes.length()>3500)best.notes=best.notes.substring(0,3500)+"…";
                break;
            }
        }
        return best;
    }
    void check(boolean manual){
        if(closed||busy)return;busy=true;
        if(manual)showProgress("Checking for updates…",false);
        worker.execute(()->{
            try{
                Release r=find();
                ui(()->{dismiss();busy=false;
                    if(r==null){if(manual)message("No newer published update","You're using the latest available version, or the signed release channel has not been configured yet.");return;}
                    new AlertDialog.Builder(a).setTitle("Update available")
                        .setMessage(r.name+"\nDownload: "+String.format(Locale.US,"%.1f MB",r.size/1e6)+"\n\n"+r.notes)
                        .setPositiveButton("Download",(d,w)->download(r)).setNegativeButton("Later",null).show();
                });
            }catch(Exception e){ui(()->{dismiss();busy=false;if(manual)message("Update check unavailable","Check your internet connection and try again. Offline gameplay is unaffected.");});}
        });
    }
    private void message(String title,String body){new AlertDialog.Builder(a).setTitle(title).setMessage(body).setPositiveButton("OK",null).show();}
    private void showProgress(String title,boolean determinate){
        progress=new ProgressDialog(a);progress.setTitle(title);progress.setMessage(determinate?"Downloading update…":"Connecting to the release server");
        progress.setProgressStyle(determinate?ProgressDialog.STYLE_HORIZONTAL:ProgressDialog.STYLE_SPINNER);
        progress.setMax(100);progress.setCancelable(false);
        if(determinate)progress.setButton(ProgressDialog.BUTTON_NEGATIVE,"Cancel",(d,w)->cancel=true);
        progress.show();
    }
    private void dismiss(){if(progress!=null){progress.dismiss();progress=null;}}
    private void download(Release r){
        if(busy||closed)return;busy=true;cancel=false;verified=null;showProgress("Steel Front update",true);
        worker.execute(()->{
            File dir=new File(a.getCacheDir(),"updates"),part=new File(dir,"download.part"),apk=new File(dir,"SteelFront-Android.apk");
            try{
                if(!dir.isDirectory()&&!dir.mkdirs())throw new IOException("Cache unavailable");
                part.delete();apk.delete();
                if(dir.getUsableSpace()<r.size+32*1024*1024L)throw new IOException("Not enough free space");
                MessageDigest md=MessageDigest.getInstance("SHA-256");long total=0;
                HttpURLConnection c=open(BASE+r.tag+"/"+APK,false);
                try(InputStream in=c.getInputStream();OutputStream out=new BufferedOutputStream(new FileOutputStream(part))){
                    byte[] b=new byte[65536];int n,last=-1;
                    while((n=in.read(b))!=-1){
                        if(cancel||closed)throw new InterruptedIOException("Cancelled");
                        total+=n;if(total>r.size||total>MAX)throw new IOException("Incorrect download size");
                        md.update(b,0,n);out.write(b,0,n);
                        int percent=(int)(total*100/r.size);
                        if(percent!=last){last=percent;ui(()->{if(progress!=null)progress.setProgress(percent);});}
                    }
                }finally{c.disconnect();}
                if(cancel||closed)throw new InterruptedIOException("Cancelled");
                if(total!=r.size||!hex(md.digest()).equals(r.sha))throw new IOException("SHA-256 mismatch");
                if(!part.renameTo(apk))throw new IOException("Cannot save package");
                verify(apk,r.code);
                ui(()->{dismiss();busy=false;verified=apk;
                    new AlertDialog.Builder(a).setTitle("Update verified").setMessage("Install this update? Your existing game data will be retained.")
                    .setPositiveButton("Install",(d,w)->retryInstall()).setNegativeButton("Later",(d,w)->{verified=null;apk.delete();}).show();
                });
            }catch(Exception e){part.delete();apk.delete();ui(()->{dismiss();busy=false;if(!cancel)message("Update not installed",e.getMessage()==null?"Download or verification failed":e.getMessage());});}
        });
    }
    private static String hex(byte[] bytes){StringBuilder s=new StringBuilder();for(byte b:bytes)s.append(String.format(Locale.ROOT,"%02x",b&255));return s.toString();}
    @SuppressWarnings("deprecation")
    private Set<String> signers(PackageInfo p) throws Exception{
        Signature[] signatures=android.os.Build.VERSION.SDK_INT>=28?p.signingInfo.getApkContentsSigners():p.signatures;
        if(signatures==null||signatures.length==0)throw new IOException("No APK signing certificate");
        Set<String> result=new HashSet<>();for(Signature s:signatures)result.add(hex(MessageDigest.getInstance("SHA-256").digest(s.toByteArray())));
        return result;
    }
    @SuppressWarnings("deprecation")
    private void verify(File apk,long code) throws Exception{
        PackageManager pm=a.getPackageManager();
        int flag=android.os.Build.VERSION.SDK_INT>=28?PackageManager.GET_SIGNING_CERTIFICATES:PackageManager.GET_SIGNATURES;
        PackageInfo candidate=pm.getPackageArchiveInfo(apk.getAbsolutePath(),flag);
        PackageInfo installed=pm.getPackageInfo(a.getPackageName(),flag);
        if(candidate==null||!a.getPackageName().equals(candidate.packageName)||version(candidate)!=code||code<=version(installed))throw new IOException("Wrong package or version");
        if(!signers(candidate).equals(signers(installed)))throw new IOException("Signing key differs from your installed preview. Install the official signed edition once to enable future updates.");
    }
    void permissionReturned(){
        if(a.getPackageManager().canRequestPackageInstalls())retryInstall();
        else message("Installation not permitted","You can check for updates again when ready.");
    }
    void retryInstall(){
        if(closed||verified==null||!verified.isFile())return;
        try{
            if(!a.getPackageManager().canRequestPackageInstalls()){
                Intent permission=new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,Uri.parse("package:"+a.getPackageName()));
                a.startActivityForResult(permission,INSTALL_PERMISSION);return;
            }
            Uri uri=FileProvider.getUriForFile(a,a.getPackageName()+".updates",verified);
            Intent install=new Intent(Intent.ACTION_VIEW).setDataAndType(uri,"application/vnd.android.package-archive");
            install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);a.startActivity(install);
            verified=null;
        }catch(Exception e){message("Installation unavailable","Android did not open the package installer. Check the install-from-this-source setting.");}
    }
    void close(){closed=true;cancel=true;dismiss();worker.shutdownNow();}
}
