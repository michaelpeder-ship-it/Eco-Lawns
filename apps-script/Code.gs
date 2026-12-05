/**
 * Eco Lawns website estimate form handler (Google Apps Script web app).
 * Receives the form POST, logs it to a Google Sheet, creates a lead in SingleOps
 * (when configured), and emails info@ecolawnsco.com with the result.
 * Deploy as a web app:  Execute as: Me   |   Who has access: Anyone
 *
 * SingleOps settings live in Project Settings > Script properties (never in the website code):
 *   SINGLEOPS_EMAIL        API user email supplied by SingleOps support
 *   SINGLEOPS_TOKEN        API token supplied by SingleOps support
 *   SINGLEOPS_OPERATION_ID numeric operation id (run singleOpsDiscover() to list them)
 *   SINGLEOPS_SOURCE_INPUT_ID  optional custom input id for "lead source"
 *   SINGLEOPS_SOURCE_VALUE     optional value for that input, e.g. Website
 */
var TO_EMAIL = "info@ecolawnsco.com";
var SHEET_NAME = "Website Estimate Requests";
var SO_BASE = "https://app.singleops.com/api/v1";

function doPost(e) {
  var p = (e && e.parameter) || {};
  if (p.website) { return ok_(); }                       // honeypot: bots fill this
  var name = clean_(p.name), address = clean_(p.address),
      phone = clean_(p.phone), email = clean_(p.email),
      services = clean_(p.services), notes = clean_(p.notes);
  if (!name || !address || !email || !services || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return ok_();                                         // quietly drop invalid posts
  }
  var row = 0;
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sheet = getSheet_();
    sheet.appendRow([new Date(), name, address, phone, email, services, notes, "New", "Pending"]);
    row = sheet.getLastRow();
  } finally {
    lock.releaseLock();
  }

  var soStatus;
  try {
    soStatus = pushToSingleOps_({ name: name, address: address, phone: phone, email: email, services: services, notes: notes });
  } catch (err) {
    soStatus = "SingleOps error: " + String(err).slice(0, 200);
  }
  try { getSheet_().getRange(row, 9).setValue(soStatus); } catch (e2) {}

  var body = "New estimate request from the website\n\n" +
    "Name: " + name + "\nService address: " + address + "\nPhone: " + phone +
    "\nEmail: " + email + "\nServices: " + services + "\nNotes: " + notes +
    "\n\nSingleOps: " + soStatus + "\n";
  MailApp.sendEmail({
    to: TO_EMAIL,
    replyTo: email,
    subject: "Estimate request - " + name,
    body: body
  });
  return ok_();
}

function doGet() { return ContentService.createTextOutput("Eco Lawns form endpoint"); }

function clean_(v) { return String(v || "").replace(/[\r\n]+/g, " ").trim().slice(0, 1000); }
function ok_() { return ContentService.createTextOutput("ok"); }

/** Creates a lead in SingleOps via POST /jobs. Returns a short status string. */
function pushToSingleOps_(r) {
  var props = PropertiesService.getScriptProperties();
  var userEmail = props.getProperty("SINGLEOPS_EMAIL");
  var token = props.getProperty("SINGLEOPS_TOKEN");
  var opId = parseInt(props.getProperty("SINGLEOPS_OPERATION_ID"), 10);
  if (!userEmail || !token || !opId) { return "SingleOps not configured (lead only in sheet and email)"; }

  var parts = r.name.split(/\s+/);
  var first = parts.shift() || r.name;
  var last = parts.join(" ");
  var zipMatch = r.address.match(/\b(\d{5})(?:-\d{4})?\b/);

  var job = {
    operation_id: opId,
    name: ("Website: " + r.services).slice(0, 41),
    job_notes: ("Website estimate request. Services: " + r.services + ". Notes: " + r.notes).slice(0, 4000)
  };
  var srcId = parseInt(props.getProperty("SINGLEOPS_SOURCE_INPUT_ID"), 10);
  var srcVal = props.getProperty("SINGLEOPS_SOURCE_VALUE");
  if (srcId && srcVal) { job.custom_input_values = [{ custom_input_id: srcId, value: srcVal }]; }

  var payload = { user_email: userEmail, user_token: token, job: job };

  var clientId = findClientId_(r.email, userEmail, token);
  if (clientId) {
    job.client_id = clientId;
  } else {
    payload.portal_lead = {
      first_name: first, last_name: last, email: r.email, phone: r.phone,
      address: r.address, us_state: "MI", zip: zipMatch ? zipMatch[1] : ""
    };
  }

  var resp = UrlFetchApp.fetch(SO_BASE + "/jobs", {
    method: "post", contentType: "application/json",
    payload: JSON.stringify(payload), muteHttpExceptions: true
  });
  var code = resp.getResponseCode();
  var data = {};
  try { data = JSON.parse(resp.getContentText()); } catch (x) {}
  if (code >= 200 && code < 300 && data.success) {
    return "Lead created in SingleOps (id " + data.id + (clientId ? ", existing client" : ", new client") + "). Confirm client/location in SingleOps.";
  }
  return "SingleOps rejected (HTTP " + code + "): " + String(data.error || resp.getContentText()).slice(0, 200);
}

/** Exact email match only; returns a client id or null. Any problem means "treat as new". */
function findClientId_(email, userEmail, token) {
  try {
    var url = SO_BASE + "/clients/search_by_field?search_field=email&search_term=" + encodeURIComponent(email) +
      "&user_email=" + encodeURIComponent(userEmail) + "&user_token=" + encodeURIComponent(token);
    var resp = UrlFetchApp.fetch(url, { muteHttpExceptions: true });
    if (resp.getResponseCode() !== 200) { return null; }
    var data = JSON.parse(resp.getContentText());
    var list = Array.isArray(data) ? data : (data.clients || data.results || []);
    for (var i = 0; i < list.length; i++) {
      if (String(list[i].email || "").toLowerCase() === email.toLowerCase() && list[i].id) { return list[i].id; }
    }
  } catch (e) {}
  return null;
}

/** Run once from the editor: lists operation ids and custom inputs in the Execution log (no secrets printed). */
function singleOpsDiscover() {
  var props = PropertiesService.getScriptProperties();
  var q = "?user_email=" + encodeURIComponent(props.getProperty("SINGLEOPS_EMAIL")) +
          "&user_token=" + encodeURIComponent(props.getProperty("SINGLEOPS_TOKEN"));
  ["operations", "custom_inputs"].forEach(function (what) {
    var resp = UrlFetchApp.fetch(SO_BASE + "/" + what + q, { muteHttpExceptions: true });
    Logger.log(what.toUpperCase() + " (HTTP " + resp.getResponseCode() + "): " + resp.getContentText().slice(0, 6000));
  });
}

function getSheet_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty("SHEET_ID");
  var ss;
  if (id) { ss = SpreadsheetApp.openById(id); }
  else {
    ss = SpreadsheetApp.create(SHEET_NAME);
    props.setProperty("SHEET_ID", ss.getId());
    ss.getActiveSheet().appendRow(["Received", "Name", "Service address", "Phone", "Email", "Services", "Notes", "Status", "SingleOps"]);
  }
  return ss.getSheets()[0];
}
