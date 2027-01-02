package com.ansaridata.myfeed;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.ProgressDialog;
import android.app.UiModeManager;
import android.content.Intent;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;

public class MainActivity extends Activity {
    private static final int CURRENT_VERSION = 4;
    private static final String RELEASES_API = "https://api.github.com/repos/Ansaridata/yt-feeds/releases/latest";
    private static final String[] SMARTTUBE_PACKAGES = {
            "com.teamsmart.videomanager.tv",
            "com.liskovsoft.smarttubetv.beta",
            "org.smarttube.stable",
            "org.smarttube.beta"
    };

    private FrameLayout rootLayout;
    private WebView webView;
    private View customView;
    private WebChromeClient.CustomViewCallback customViewCallback;
    private String pendingApkUrl = null;

    private boolean isTelevision() {
        UiModeManager uiModeManager = (UiModeManager) getSystemService(UI_MODE_SERVICE);
        return uiModeManager != null && uiModeManager.getCurrentModeType() == Configuration.UI_MODE_TYPE_TELEVISION;
    }

    private boolean isPackageInstalled(String packageName) {
        try {
            getPackageManager().getPackageInfo(packageName, 0);
            return true;
        } catch (PackageManager.NameNotFoundException e) {
            return false;
        }
    }

    private void openExternalUri(Uri uri) {
        String host = uri.getHost() != null ? uri.getHost().toLowerCase() : "";
        boolean isYouTubeLink = host.equals("youtu.be")
                || host.equals("youtube.com")
                || host.endsWith(".youtube.com");

        if (isYouTubeLink) {
            for (String pkg : SMARTTUBE_PACKAGES) {
                if (isPackageInstalled(pkg)) {
                    try {
                        Intent stIntent = new Intent(Intent.ACTION_VIEW, uri);
                        stIntent.setPackage(pkg);
                        startActivity(stIntent);
                        return;
                    } catch (Exception ignored) {
                    }
                }
            }
        }

        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception ignored) {
        }
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        boolean isTv = isTelevision();
        if (isTv) {
            setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE);
        }

        requestWindowFeature(Window.FEATURE_NO_TITLE);
        getWindow().setStatusBarColor(Color.parseColor("#0f0f0f"));
        getWindow().setNavigationBarColor(Color.parseColor("#0f0f0f"));

        rootLayout = new FrameLayout(this);
        rootLayout.setBackgroundColor(Color.parseColor("#0f0f0f"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#0f0f0f"));
        webView.setFocusable(true);
        webView.setFocusableInTouchMode(true);

        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_DEFAULT);
        if (isTv) {
            s.setUserAgentString(s.getUserAgentString() + " MyFeedTV");
        }

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onShowCustomView(View view, CustomViewCallback callback) {
                if (customView != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                customView = view;
                customViewCallback = callback;
                webView.setVisibility(View.GONE);
                rootLayout.addView(customView, new FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                ));
                getWindow().getDecorView().setSystemUiVisibility(
                        View.SYSTEM_UI_FLAG_FULLSCREEN
                                | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                                | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                );
            }

            @Override
            public void onHideCustomView() {
                hideFullscreenView();
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if (!request.isForMainFrame()) {
                    return false;
                }
                Uri uri = request.getUrl();
                String host = uri.getHost();
                if (host != null && host.endsWith("ansaridata.github.io")) {
                    return false;
                }
                openExternalUri(uri);
                return true;
            }
        });

        rootLayout.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        setContentView(rootLayout);
        webView.requestFocus();
        webView.loadUrl(isTv ? "https://ansaridata.github.io/yt-feeds/?tv=1" : "https://ansaridata.github.io/yt-feeds/");

        checkForAppUpdate();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (pendingApkUrl != null && Build.VERSION.SDK_INT >= 26) {
            if (getPackageManager().canRequestPackageInstalls()) {
                String url = pendingApkUrl;
                pendingApkUrl = null;
                downloadAndInstallApk(url);
            }
        }
    }

    private void checkForAppUpdate() {
        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(RELEASES_API);
                conn = (HttpURLConnection) url.openConnection();
                conn.setRequestMethod("GET");
                conn.setRequestProperty("Accept", "application/vnd.github+json");
                conn.setRequestProperty("User-Agent", "MyFeedApp");
                conn.setConnectTimeout(8000);
                conn.setReadTimeout(8000);

                if (conn.getResponseCode() != 200) return;

                BufferedReader br = new BufferedReader(new InputStreamReader(conn.getInputStream()));
                StringBuilder sb = new StringBuilder();
                String line;
                while ((line = br.readLine()) != null) sb.append(line);
                br.close();

                JSONObject rel = new JSONObject(sb.toString());
                String tag = rel.optString("tag_name", "").replaceAll("[^0-9]", "");
                if (tag.isEmpty()) return;
                int remoteVer = Integer.parseInt(tag);
                if (remoteVer <= CURRENT_VERSION) return;

                JSONArray assets = rel.optJSONArray("assets");
                if (assets == null) return;
                String foundApkUrl = null;
                for (int i = 0; i < assets.length(); i++) {
                    JSONObject asset = assets.getJSONObject(i);
                    String name = asset.optString("name", "");
                    if (name.endsWith(".apk")) {
                        foundApkUrl = asset.optString("browser_download_url", "");
                        break;
                    }
                }
                if (foundApkUrl == null || foundApkUrl.isEmpty()) return;

                final String apkUrl = foundApkUrl;
                runOnUiThread(() -> {
                    if (isFinishing()) return;
                    new AlertDialog.Builder(MainActivity.this)
                            .setTitle("App Update Available (v" + remoteVer + ")")
                            .setMessage("My Feed ka naya version available hai. Kya abhi download karke install karein?")
                            .setPositiveButton("Update Now", (d, w) -> startApkUpdate(apkUrl))
                            .setNegativeButton("Later", null)
                            .show();
                });
            } catch (Exception ignored) {
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    private void startApkUpdate(String apkUrl) {
        if (Build.VERSION.SDK_INT >= 26 && !getPackageManager().canRequestPackageInstalls()) {
            pendingApkUrl = apkUrl;
            Toast.makeText(this, "Install permission ON karein, phir wapas aayein", Toast.LENGTH_LONG).show();
            try {
                Intent permIntent = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                        Uri.parse("package:" + getPackageName()));
                startActivity(permIntent);
            } catch (Exception e) {
                Toast.makeText(this, "Settings me Install Unknown Apps allow karein", Toast.LENGTH_LONG).show();
            }
            return;
        }
        downloadAndInstallApk(apkUrl);
    }

    private void downloadAndInstallApk(String apkUrl) {
        ProgressDialog pd = new ProgressDialog(this);
        pd.setMessage("Naya update download ho raha hai...");
        pd.setCancelable(false);
        pd.show();

        new Thread(() -> {
            HttpURLConnection conn = null;
            try {
                URL url = new URL(apkUrl);
                conn = (HttpURLConnection) url.openConnection();
                conn.setInstanceFollowRedirects(true);
                conn.setRequestProperty("User-Agent", "MyFeedApp");
                conn.setConnectTimeout(15000);
                conn.setReadTimeout(20000);

                File outFile = new File(getCacheDir(), "update.apk");
                if (outFile.exists()) outFile.delete();

                InputStream in = conn.getInputStream();
                FileOutputStream out = new FileOutputStream(outFile);
                byte[] buf = new byte[8192];
                int len;
                while ((len = in.read(buf)) > 0) {
                    out.write(buf, 0, len);
                }
                out.flush();
                out.close();
                in.close();

                runOnUiThread(() -> {
                    if (pd.isShowing()) pd.dismiss();
                    Uri apkUri = Uri.parse("content://com.ansaridata.myfeed.provider/update.apk");
                    Intent install = new Intent(Intent.ACTION_VIEW);
                    install.setDataAndType(apkUri, "application/vnd.android.package-archive");
                    install.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                    startActivity(install);
                });
            } catch (Exception e) {
                runOnUiThread(() -> {
                    if (pd.isShowing()) pd.dismiss();
                    Toast.makeText(MainActivity.this, "Update download fail hua: " + e.getMessage(), Toast.LENGTH_LONG).show();
                });
            } finally {
                if (conn != null) conn.disconnect();
            }
        }).start();
    }

    private void hideFullscreenView() {
        if (customView == null) return;
        rootLayout.removeView(customView);
        customView = null;
        if (customViewCallback != null) {
            customViewCallback.onCustomViewHidden();
            customViewCallback = null;
        }
        webView.setVisibility(View.VISIBLE);
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
        webView.requestFocus();
    }

    @Override
    public void onBackPressed() {
        if (customView != null) {
            hideFullscreenView();
            return;
        }
        if (webView != null) {
            webView.evaluateJavascript("(function(){return window.handleTvBack ? window.handleTvBack() : false;})()", value -> {
                if (!"true".equals(value)) {
                    if (webView.canGoBack()) {
                        webView.goBack();
                    } else {
                        finish();
                    }
                }
            });
        } else {
            super.onBackPressed();
        }
    }
}
