/**
 * Eco Lawns website estimate form handler (Google Apps Script web app).
 * Receives the form POST, logs it to a Google Sheet, and emails info@ecolawnsco.com.
 * Setup: see the steps in the project doc / chat. Deploy as a web app:
 *   Execute as: Me   |   Who has access: Anyone
 */
var TO_EMAIL = "info@ecolawnsco.com";
var SHEET_NAME = "Website Estimate Requests";

function doPost(e) {
  var p = (e && e.parameter) || {};
  if (p.website) { return ok_(); }                       // honeypot: bots fill this
  var name = clean_(p.name), address = clean_(p.address),
      phone = clean_(p.phone), email = clean_(p.email),
      services = clean_(p.services), notes = clean_(p.notes);
  if (!name || !address || !email || !services || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) {
    return ok_();                                         // quietly drop invalid posts
  }
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sheet = getSheet_();
    sheet.appendRow([new Date(), name, address, phone, email, services, notes, "New"]);
  } finally {
    lock.releaseLock();
  }
  var body = "New estimate request from the website\n\n" +
    "Name: " + name + "\nService address: " + address + "\nPhone: " + phone +
    "\nEmail: " + email + "\nServices: " + services + "\nNotes: " + notes + "\n";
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

function getSheet_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty("SHEET_ID");
  var ss;
  if (id) { ss = SpreadsheetApp.openById(id); }
  else {
    ss = SpreadsheetApp.create(SHEET_NAME);
    props.setProperty("SHEET_ID", ss.getId());
    ss.getActiveSheet().appendRow(["Received", "Name", "Service address", "Phone", "Email", "Services", "Notes", "Status"]);
  }
  return ss.getSheets()[0];
}
