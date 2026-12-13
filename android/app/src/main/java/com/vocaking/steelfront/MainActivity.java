package com.vocaking.steelfront;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.res.AssetManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;
import android.view.View;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.WindowManager;
import android.webkit.ConsoleMessage;
import android.webkit.JavascriptInterface;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;
import android.widget.FrameLayout;
import androidx.webkit.WebViewAssetLoader;
import java.io.ByteArrayInputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.Locale;

public final class MainActivity extends Activity {
    private static final String TAG = "SteelFront";
    private static final String HOST = "appassets.androidplatform.net";
    private static final String PREFIX = "/tank-war/";
    private static final String START = "https://" + HOST + PREFIX + "?mobile=1";
    private static final int OPEN_JSON = 501, SAVE_JSON = 502;
    private static final int MAX_JSON = 2 * 1024 * 1024;
    private WebView web;
    private ForgeIntroView intro;
    private FrameLayout root;
    private UpdateManager updates;
    private boolean checkedAtStartup;
    private ValueCallback<Uri[]> chooser;
    private byte[] pendingExport;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        updates = new UpdateManager(this);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        // Keep the game away from display cutouts; immersive system bars can be
        // revealed by the standard edge gesture.
        if (Build.VERSION.SDK_INT >= 28) {
            WindowManager.LayoutParams lp = getWindow().getAttributes();
            lp.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_NEVER;
            getWindow().setAttributes(lp);
        }
        setupWeb();
        immersive();
    }

    private void setupWeb() {
        web = new WebView(this);
        web.setBackgroundColor(Color.BLACK);
        root = new FrameLayout(this);
        root.setBackgroundColor(0xff090d10);
        root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        intro = new ForgeIntroView(this);
        root.addView(intro, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root);
        final ForgeIntroView currentIntro = intro;
        currentIntro.setCompletion(() -> {
            if (intro != currentIntro) return;
            root.removeView(currentIntro);
            intro = null;
            if (currentIntro.isReady() && !checkedAtStartup) {
                checkedAtStartup = true;
                updates.check(false);
            }
        });
        currentIntro.postDelayed(() -> {
            if (intro != currentIntro || currentIntro.isReady() || isFinishing()) return;
            currentIntro.showSlow();
        }, 8000);
        currentIntro.postDelayed(() -> {
            if (intro != currentIntro || currentIntro.isReady() || isFinishing()) return;
            currentIntro.reveal();
        }, 20000);
        if (Build.VERSION.SDK_INT >= 28) {
            web.setOnApplyWindowInsetsListener((v, insets) -> {
                android.view.DisplayCutout cutout = insets.getDisplayCutout();
                v.setPadding(cutout == null ? 0 : cutout.getSafeInsetLeft(),
                    cutout == null ? 0 : cutout.getSafeInsetTop(),
                    cutout == null ? 0 : cutout.getSafeInsetRight(),
                    cutout == null ? 0 : cutout.getSafeInsetBottom());
                return insets;
            });
            web.requestApplyInsets();
        }
        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(true); // SAF-selected JSON only; no file:// access
        s.setAllowFileAccessFromFileURLs(false);
        s.setAllowUniversalAccessFromFileURLs(false);
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setMediaPlaybackRequiresUserGesture(true);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setDisplayZoomControls(false);
        s.setJavaScriptCanOpenWindowsAutomatically(false);
        s.setSupportMultipleWindows(false);
        s.setTextZoom(100);
        web.setOverScrollMode(View.OVER_SCROLL_NEVER);
        WebView.setWebContentsDebuggingEnabled((getApplicationInfo().flags & android.content.pm.ApplicationInfo.FLAG_DEBUGGABLE) != 0);

        WebViewAssetLoader loader = new WebViewAssetLoader.Builder()
            .setDomain(HOST).addPathHandler(PREFIX, this::localAsset).build();
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest req) {
                return !isLocal(req.getUrl());
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest req) {
                Uri uri = req.getUrl();
                if (!isLocal(uri)) return errorResponse(403, "Blocked");
                WebResourceResponse response = loader.shouldInterceptRequest(uri);
                return response != null ? response : errorResponse(404, "Not found");
            }
            @Override public void onPageFinished(WebView v, String url) {
                Log.i(TAG, "Local page loaded: " + url);
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail detail) {
                if (web == v) { web = null; if (intro != null) { root.removeView(intro); intro = null; } }
                android.view.ViewGroup parent = (android.view.ViewGroup) v.getParent();
                if (parent != null) parent.removeView(v);
                v.destroy();
                new AlertDialog.Builder(MainActivity.this)
                    .setTitle("Graphics renderer stopped")
                    .setMessage("Restart the garage. If this repeats, update Android System WebView and use Low graphics.")
                    .setPositiveButton("Restart", (d,w) -> { setupWeb(); immersive(); })
                    .setNegativeButton("Close", (d,w) -> finish()).setCancelable(false).show();
                return true;
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage msg) {
                if (msg.messageLevel() == ConsoleMessage.MessageLevel.ERROR) Log.e(TAG, msg.message());
                return true;
            }
            @Override public boolean onShowFileChooser(WebView v, ValueCallback<Uri[]> cb, FileChooserParams params) {
                if (chooser != null) chooser.onReceiveValue(null);
                chooser = cb;
                Intent intent = new Intent(Intent.ACTION_OPEN_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("application/json");
                intent.putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"application/json","text/plain","application/octet-stream"});
                try { startActivityForResult(intent, OPEN_JSON); }
                catch (Exception ex) { chooser.onReceiveValue(null); chooser = null; }
                return true;
            }
        });
        web.addJavascriptInterface(new LocalBridge(web), "SteelFrontAndroid");
        web.loadUrl(START);
    }

    private static boolean isLocal(Uri u) {
        return "https".equals(u.getScheme()) && HOST.equals(u.getHost())
            && (u.getPort() == -1 || u.getPort() == 443) && u.getUserInfo() == null
            && u.getPath() != null && u.getPath().startsWith(PREFIX);
    }

    private WebResourceResponse localAsset(String path) {
        if (path == null || path.isEmpty()) path = "index.html";
        if (path.startsWith("/") || path.contains("..") || path.contains("\\")) return errorResponse(403, "Blocked path");
        String name = path.toLowerCase(Locale.ROOT);
        String mime = "application/octet-stream";
        if (name.endsWith(".html")) mime = "text/html";
        else if (name.endsWith(".js") || name.endsWith(".mjs")) mime = "application/javascript";
        else if (name.endsWith(".css")) mime = "text/css";
        else if (name.endsWith(".wasm")) mime = "application/wasm";
        else if (name.endsWith(".json")) mime = "application/json";
        else if (name.endsWith(".glb")) mime = "model/gltf-binary";
        else if (name.endsWith(".gltf")) mime = "model/gltf+json";
        else if (name.endsWith(".png")) mime = "image/png";
        else if (name.endsWith(".jpg") || name.endsWith(".jpeg")) mime = "image/jpeg";
        else if (name.endsWith(".webp")) mime = "image/webp";
        else if (name.endsWith(".svg")) mime = "image/svg+xml";
        else if (name.endsWith(".woff2")) mime = "font/woff2";
        else if (name.endsWith(".ogg")) mime = "audio/ogg";
        else if (name.endsWith(".mp3")) mime = "audio/mpeg";
        else if (name.endsWith(".wav")) mime = "audio/wav";
        try {
            InputStream stream = getAssets().open("web/" + path, AssetManager.ACCESS_STREAMING);
            String encoding = mime.startsWith("text/") || mime.equals("application/javascript") || mime.equals("application/json") ? "UTF-8" : null;
            return new WebResourceResponse(mime, encoding, 200, "OK",
                Collections.singletonMap("Cache-Control", "no-cache"), stream);
        } catch (Exception ex) {
            Log.w(TAG, "Missing local asset: " + path);
            return errorResponse(404, "Not found");
        }
    }
    private static WebResourceResponse errorResponse(int code, String reason) {
        return new WebResourceResponse("text/plain","UTF-8",code,reason,Collections.emptyMap(),
            new ByteArrayInputStream(reason.getBytes(StandardCharsets.UTF_8)));
    }

    private final class LocalBridge {
        private final WebView owner;
        LocalBridge(WebView owner) { this.owner = owner; }
        @JavascriptInterface public void checkForUpdates() {
            runOnUiThread(() -> { if (web == owner && intro == null) updates.check(true); });
        }
        @JavascriptInterface public void garageReady() {
            runOnUiThread(() -> { if (web == owner && intro != null) intro.markReady(); });
        }
        @JavascriptInterface public void startupFailed() {
            runOnUiThread(() -> { if (web == owner && intro != null) intro.reveal(); });
        }
        @JavascriptInterface public void saveBalance(String json) {
            if (json == null || json.length() > MAX_JSON) return;
            byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
            runOnUiThread(() -> {
                if (pendingExport != null || bytes.length > MAX_JSON) { exportResult("error"); return; }
                pendingExport = bytes;
                Intent intent = new Intent(Intent.ACTION_CREATE_DOCUMENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType("application/json");
                intent.putExtra(Intent.EXTRA_TITLE, "balanceDefaults.json");
                try { startActivityForResult(intent, SAVE_JSON); }
                catch (Exception ex) { pendingExport = null; exportResult("error"); }
            });
        }
    }

    @Override protected void onActivityResult(int request, int result, Intent data) {
        super.onActivityResult(request, result, data);
        if (request == UpdateManager.INSTALL_PERMISSION) { updates.permissionReturned(); return; }
        if (request == OPEN_JSON) {
            ValueCallback<Uri[]> callback = chooser;
            chooser = null;
            if (callback != null) callback.onReceiveValue(result == RESULT_OK && data != null && data.getData() != null
                ? new Uri[]{data.getData()} : null);
        } else if (request == SAVE_JSON) {
            byte[] payload = pendingExport;
            pendingExport = null;
            if (result != RESULT_OK || data == null || data.getData() == null) { exportResult("cancelled"); return; }
            if (payload == null) { exportResult("error"); return; }
            Uri target = data.getData();
            new Thread(() -> {
                String outcome = "saved";
                try (OutputStream out = getContentResolver().openOutputStream(target, "wt")) {
                    if (out == null) throw new IllegalStateException("No output stream");
                    out.write(payload);
                } catch (Exception ex) { Log.e(TAG,"Export failed",ex); outcome = "error"; }
                String finalOutcome = outcome;
                runOnUiThread(() -> exportResult(finalOutcome));
            }).start();
        }
    }
    private void exportResult(String result) {
        if (web != null) web.evaluateJavascript("window.dispatchEvent(new CustomEvent('steel-front-export',{detail:'"+result+"'}))", null);
        if ("error".equals(result)) Toast.makeText(this, "Unable to save configuration", Toast.LENGTH_SHORT).show();
    }

    @Override public void onBackPressed() {
        if (web == null) { finish(); return; }
        if (intro != null) { if (intro.isReady()) intro.reveal(); else new AlertDialog.Builder(this).setMessage("Exit Steel Front?").setPositiveButton("Exit",(d,w)->finish()).setNegativeButton("Cancel",null).show(); return; }
        web.evaluateJavascript("(function(){if(window.__closeGraphicsSettings){window.__closeGraphicsSettings();return 'handled';}if(window.__closeTouchLayoutEditor){window.__closeTouchLayoutEditor();return 'handled';}if(window.__closeMobileGaragePanel?.())return 'handled';var g=window.__game;if(g&&!g.ended){g.setPaused(!g.paused);return 'handled';}var b=document.querySelector('.mobile-inspect-back:not([hidden])');if(b){b.click();return 'handled';}if(document.getElementById('save-return'))return 'editor';return 'exit';})()", value -> {
            if ("\"handled\"".equals(value)) return;
            if ("\"editor\"".equals(value)) {
                new AlertDialog.Builder(this).setMessage("Return to garage? Unsaved balance changes may be lost.")
                    .setPositiveButton("Return",(d,w)->web.loadUrl(START)).setNegativeButton("Cancel",null).show();
            } else new AlertDialog.Builder(this).setMessage("Exit Steel Front?")
                .setPositiveButton("Exit",(d,w)->finish()).setNegativeButton("Cancel",null).show();
        });
    }
    private void immersive() {
        if (Build.VERSION.SDK_INT >= 30) {
            WindowInsetsController c = getWindow().getInsetsController();
            if (c != null) { c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); c.hide(WindowInsets.Type.systemBars()); }
        } else getWindow().getDecorView().setSystemUiVisibility(
            View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
    }
    @Override public void onWindowFocusChanged(boolean focus) {
        super.onWindowFocusChanged(focus); if (focus) immersive();
    }
    @Override protected void onPause() {
        if (web != null) { web.evaluateJavascript("window.__steelFrontAndroidLifecycle?.(false)",null); web.onPause(); }
        super.onPause();
    }
    @Override protected void onResume() {
        super.onResume(); if (web != null) { web.onResume(); web.evaluateJavascript("window.__steelFrontAndroidLifecycle?.(true)",null); } immersive();
    }
    @Override protected void onDestroy() {
        if (updates != null) updates.close();
        if (chooser != null) { chooser.onReceiveValue(null); chooser = null; }
        if (intro != null) { intro.setCompletion(null); intro = null; }
        if (web != null) { web.removeJavascriptInterface("SteelFrontAndroid"); web.destroy(); web = null; }
        super.onDestroy();
    }
}
