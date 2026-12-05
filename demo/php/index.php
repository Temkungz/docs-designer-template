<?php
/*
 * COPY-PASTE EXAMPLE (not part of the automated test-suite, not production-hardened).
 * Smoke-tested once by hand: `php -S localhost:8080 -t demo/php` + headless Chromium, PHP 8.x.
 *
 * What it shows: a PHP page that
 *   1. loads the editor with ONE <script> tag (the standalone bundle),
 *   2. puts the saved JSON into the `value` attribute of <docs-designer-template>,
 *   3. posts the JSON back to this same file when you press Save.
 * The server never runs the editor: it only stores a JSON string (here in a file; use your database).
 *
 * Run (from the repository root):  npm run demo:php     then open http://localhost:8080
 * That command builds the bundle, copies it to demo/php/vendor/ and starts `php -S localhost:8080 -t demo/php`.
 * You need PHP 8 or newer installed (macOS: `brew install php`). Step by step: demo/README.md.
 */

$storage = __DIR__ . '/storage/document.json';

// ---- Save endpoint: POST index.php?action=save with the raw JSON as the request body ----
if ($_SERVER['REQUEST_METHOD'] === 'POST' && ($_GET['action'] ?? '') === 'save') {
    $body = file_get_contents('php://input');
    json_decode($body);
    if (json_last_error() !== JSON_ERROR_NONE) {
        http_response_code(400);
        header('Content-Type: application/json');
        echo json_encode(['ok' => false, 'error' => 'invalid JSON']);
        exit;
    }
    if (!is_dir(dirname($storage))) {
        mkdir(dirname($storage), 0775, true);
    }
    file_put_contents($storage, $body); // store the string as-is
    header('Content-Type: application/json');
    echo json_encode(['ok' => true, 'bytes' => strlen($body)]);
    exit;
}

// ---- Load: the stored JSON, or a small starter document ----
$starter = json_encode([
    'version' => 'doc@1',
    'layout' => ['size' => 'A4', 'marginsMm' => ['top' => 25.4, 'right' => 25.4, 'bottom' => 25.4, 'left' => 25.4], 'lineHeight' => 1.3],
    'content' => ['type' => 'doc', 'content' => [
        ['type' => 'paragraph', 'content' => [['type' => 'text', 'text' => 'Hello from PHP.']]],
    ]],
], JSON_UNESCAPED_UNICODE);
$json = is_file($storage) ? file_get_contents($storage) : $starter;
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <link rel="icon" href="data:,">
  <title>docs-designer-template - PHP example</title>
  <style>
    body { font-family: system-ui, sans-serif; margin: 16px; }
    .note { margin: 0 0 12px; font-size: 13px; color: #444; }
    docs-designer-template { border: 1px solid #d5d8de; border-radius: 6px; overflow: clip; }
  </style>
</head>
<body>
  <p class="note">
    This example shows the PHP side: the stored JSON goes into the <code>value</code> attribute, and Save posts it back to this file.
    The editor itself runs in the browser; PHP only keeps a JSON string. Toolbar and rulers are the library's own (<code>toolbar ruler</code>).
  </p>
  <button id="save">Save</button> <span id="status"></span>

  <!-- htmlspecialchars makes the JSON safe inside an HTML attribute. -->
  <docs-designer-template id="editor" toolbar ruler value="<?= htmlspecialchars($json, ENT_QUOTES, 'UTF-8') ?>"></docs-designer-template>

  <script src="vendor/docs-designer-template.global.js"></script>
  <script>
    document.getElementById('save').addEventListener('click', async () => {
      const json = JSON.stringify(document.getElementById('editor').getValue())
      const res = await fetch('index.php?action=save', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: json })
      document.getElementById('status').textContent = res.ok ? 'Saved' : 'Failed'
    })
  </script>
</body>
</html>
