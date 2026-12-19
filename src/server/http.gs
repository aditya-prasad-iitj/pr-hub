/**
 * http.gs — the JSON API used by the PR Hub site hosted outside Google (GitHub Pages).
 * The page signs people in with "Sign in with Google" and sends the Google ID token with every call.
 * Here the token is checked with Google (audience = our OAuth client, not expired, verified IITJ email)
 * and only then is the call run as that person. Requests without a valid token act as "not signed in".
 */
var _tokenEmail = null;   // set for the duration of one doPost; null means "use the Apps Script session"

function doPost(e) {
  var out;
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    _tokenEmail = '';
    if (body.token) {
      var v = verifyIdToken_(String(body.token));
      if (!v.ok) out = { ok: false, code: 'BAD_TOKEN', error: v.error };
      else _tokenEmail = v.email;
    }
    if (!out) out = api(String(body.name || ''), body.args || {});
  } catch (err) {
    console.error('doPost failed: ' + ((err && err.stack) || err));
    out = { ok: false, code: 'SERVER', error: 'Something went wrong on our side. Please try again.' };
  } finally {
    _tokenEmail = null;
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/** Check a Google ID token. Results are cached (by a hash of the token) until shortly before it expires. */
function verifyIdToken_(token) {
  var S = settings_(), clientId = String(S.oauth_client_id || '').trim();
  if (!clientId) return { ok: false, error: 'Sign-in is not set up yet (oauth_client_id is empty in Settings).' };
  if (token.length > 4096) return { ok: false, error: 'Please sign in again.' };
  var key = 'tok:' + Utilities.base64EncodeWebSafe(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, token)).slice(0, 40);
  var cache = CacheService.getScriptCache(), hit = cache.get(key);
  if (hit) return JSON.parse(hit);
  var res, info;
  try {
    res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(token), { muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) return { ok: false, error: 'Your sign-in has expired. Please sign in again.' };
    info = JSON.parse(res.getContentText());
  } catch (err) {
    return { ok: false, error: 'Could not check your sign-in with Google. Please try again.' };
  }
  var nowS = Math.floor(Date.now() / 1000);
  if (info.aud !== clientId) return { ok: false, error: 'This sign-in is not for PR Hub.' };
  if (info.iss !== 'accounts.google.com' && info.iss !== 'https://accounts.google.com') return { ok: false, error: 'Please sign in again.' };
  if (!(Number(info.exp) > nowS)) return { ok: false, error: 'Your sign-in has expired. Please sign in again.' };
  if (!(info.email_verified === true || info.email_verified === 'true')) return { ok: false, error: 'Use a verified Google account.' };
  var email = String(info.email || '').toLowerCase();
  var domains = String(S.allowed_domains || '').toLowerCase().split(/[\s,;]+/).filter(Boolean);
  var admins = adminList_();
  if (domains.length && domains.indexOf(email.split('@')[1]) < 0 && admins.indexOf(email) < 0) {
    return { ok: false, error: 'Sign in with your ' + domains.join(' or ') + ' account.' };
  }
  var ok = { ok: true, email: email };
  var ttl = Math.min(600, Number(info.exp) - nowS - 30);
  if (ttl > 5) cache.put(key, JSON.stringify(ok), ttl);
  return ok;
}

/** Run once from the editor after deploying: it makes Google ask for the "connect to an external service" permission
    that checking sign-ins needs. */
function authorize() {
  UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=check', { muteHttpExceptions: true });
  return 'Permissions OK';
}
