(function(){
  var TO="info@ecolawnsco.com";
  var ENDPOINT="https://script.google.com/macros/s/AKfycbzCTslSoANUXSgLPpj_HWS6wUngXhfxEzwua1cs0O_UDYbFHhdvYMbYRL4Q5skl1Z9s/exec"; // Google Apps Script web app URL; empty means email-app fallback
  var f=document.getElementById("estimateForm"),msg=document.getElementById("formMsg");
  function mailto(d,services){
    var body="Name: "+d.get("name")+"\nService address: "+d.get("address")+"\nPhone: "+d.get("phone")+"\nEmail: "+d.get("email")+"\nServices: "+services.join(", ")+"\nNotes: "+d.get("notes")+"\n";
    window.location.href="mailto:"+TO+"?subject="+encodeURIComponent("Estimate request - "+d.get("name"))+"&body="+encodeURIComponent(body);
    msg.textContent="Your email app should open with your request filled in. Press send to finish. You can also email us at "+TO+".";
  }
  f.addEventListener("submit",function(e){
    e.preventDefault();
    var d=new FormData(f);
    if(d.get("website")){return;}
    var services=d.getAll("service");
    if(!d.get("name").trim()||!d.get("address").trim()||!d.get("email").trim()||!f.email.checkValidity()||services.length===0){
      msg.textContent="Please fill in your name, service address, a valid email, and choose at least one service.";
      return;
    }
    if(!ENDPOINT){mailto(d,services);return;}
    var btn=f.querySelector("button[type=submit]");btn.disabled=true;msg.textContent="Sending...";
    var body=new URLSearchParams();
    ["name","address","phone","email","notes","website"].forEach(function(k){body.append(k,d.get(k)||"");});
    body.append("services",services.join(", "));
    fetch(ENDPOINT,{method:"POST",mode:"no-cors",body:body}).then(function(){
      f.reset();btn.disabled=false;
      msg.textContent="Thank you. We received your request and will respond typically within 1 business day.";
    }).catch(function(){btn.disabled=false;mailto(d,services);});
  });
})();
