const cors = (origin) => ({
  "Access-Control-Allow-Origin": origin || "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,Stripe-Signature",
  "Vary": "Origin"
});
const json = (data,status=200,headers={}) => new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8",...headers}});
const clean = (v,max=1200) => String(v??"").trim().slice(0,max);
const validEmail = v => /^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(v);
const publicRow = r => ({id:r.id,kind:r.kind,company:r.company,product:r.product,quantity:r.quantity,unit:r.unit,unitPrice:r.unit_price,target:r.target_price,freight:r.freight,freightBudget:r.freight_budget,location:r.location,details:r.details,createdAt:r.created_at,checkoutReady:r.kind==="supply"&&!!r.stripe_account_id&&r.seller_status==="active"});
const tokens = s => clean(s,160).toLowerCase().replace(/[^a-z0-9 ]/g," ").split(/\\s+/).filter(x=>x.length>2);
const overlap = (a,b) => {const A=new Set(tokens(a)),B=new Set(tokens(b));if(!A.size||!B.size)return 0;let n=0;for(const x of A)if(B.has(x))n++;return n/Math.max(A.size,B.size)};
function authorized(req,env){const h=req.headers.get("Authorization")||"";return !!env.ADMIN_TOKEN&&h==="Bearer "+env.ADMIN_TOKEN}
function stripeReady(env){return !!env.STRIPE_SECRET_KEY&&env.STRIPE_SECRET_KEY.startsWith("sk_test_")&&env.LIVE_PAYMENTS_ENABLED!=="true"}
async function stripe(env,path,params,method="POST"){
  if(!stripeReady(env))throw new Error("Stripe test mode is not configured. Live payments are intentionally disabled.");
  const init={method,headers:{Authorization:"Bearer "+env.STRIPE_SECRET_KEY}};
  if(method!=="GET"){init.headers["Content-Type"]="application/x-www-form-urlencoded";init.body=params instanceof URLSearchParams?params.toString():new URLSearchParams(params||{}).toString()}
  const res=await fetch("https://api.stripe.com"+path,init),data=await res.json();
  if(!res.ok)throw new Error(data?.error?.message||"Stripe request failed");
  return data;
}
async function verifyStripeSignature(raw,header,secret){
  if(!secret||!header)return false;
  const parts=Object.fromEntries(header.split(",").map(x=>x.split("=").map(y=>y.trim())));
  if(!parts.t||!parts.v1)return false;
  const timestamp=Number(parts.t);
  if(!Number.isFinite(timestamp)||Math.abs(Date.now()/1000-timestamp)>300)return false;
  const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const sig=await crypto.subtle.sign("HMAC",key,new TextEncoder().encode(parts.t+"."+raw));
  const expected=[...new Uint8Array(sig)].map(b=>b.toString(16).padStart(2,"0")).join("");
  if(expected.length!==parts.v1.length)return false;
  let diff=0;for(let i=0;i<expected.length;i++)diff|=expected.charCodeAt(i)^parts.v1.charCodeAt(i);
  return diff===0;
}
export default {
 async fetch(req,env){
  const origin=req.headers.get("Origin")||"";
  const allowed=env.ALLOWED_ORIGIN||"*";
  const headers=cors(allowed==="*"? "*":(origin===allowed?origin:allowed));
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
  const url=new URL(req.url),path=url.pathname;
  if(!env.DB)return json({error:"Database binding DB is not configured."},500,headers);
  try{
   if(req.method==="POST"&&path==="/api/stripe/webhook"){
    const raw=await req.text();
    if(!await verifyStripeSignature(raw,req.headers.get("Stripe-Signature"),env.STRIPE_WEBHOOK_SECRET))return json({error:"Invalid webhook signature"},400);
    const event=JSON.parse(raw),obj=event.data?.object||{};
    if(event.type==="checkout.session.completed"||event.type==="checkout.session.async_payment_succeeded"){
      const orderId=obj.metadata?.deallink_order_id;
      if(orderId)await env.DB.prepare("UPDATE orders SET status='paid',stripe_payment_intent_id=?,paid_at=? WHERE id=? AND status='pending'").bind(String(obj.payment_intent||""),new Date().toISOString(),orderId).run();
    }else if(event.type==="checkout.session.expired"){
      const orderId=obj.metadata?.deallink_order_id;
      if(orderId)await env.DB.prepare("UPDATE orders SET status='expired' WHERE id=? AND status='pending'").bind(orderId).run();
    }else if(event.type==="charge.refunded"){
      const pi=String(obj.payment_intent||"");
      if(pi)await env.DB.prepare("UPDATE orders SET status='refunded' WHERE stripe_payment_intent_id=?").bind(pi).run();
    }else if(event.type==="charge.dispute.created"){
      const pi=String(obj.payment_intent||"");
      if(pi)await env.DB.prepare("UPDATE orders SET status='disputed' WHERE stripe_payment_intent_id=?").bind(pi).run();
    }
    return json({received:true});
   }
   if(!env.DB)return json({error:"Database binding DB is not configured."},500,headers);
   if(req.method==="GET"&&path==="/api/health")return json({ok:true,service:"KlubMoney DealLink API",payments:"test-mode-prepared-live-disabled"},200,headers);
   if(req.method==="GET"&&path==="/api/listings"){
    const kind=url.searchParams.get("kind");
    const query="SELECT l.*,s.stripe_account_id,s.status AS seller_status FROM listings l LEFT JOIN sellers s ON s.id=l.seller_id WHERE l.status='active'";
    const rows=kind==="supply"||kind==="demand"
      ?await env.DB.prepare(query+" AND l.kind=? ORDER BY l.created_at DESC LIMIT 250").bind(kind).all()
      :await env.DB.prepare(query+" ORDER BY l.created_at DESC LIMIT 250").all();
    return json({listings:(rows.results||[]).map(publicRow)},200,headers);
   }
   if(req.method==="GET"&&path==="/api/matches"){
    const product=clean(url.searchParams.get("product"),120),unit=clean(url.searchParams.get("unit"),30),qty=Number(url.searchParams.get("quantity")||0),target=Number(url.searchParams.get("target")||0);
    if(!product||!unit||qty<=0)return json({error:"Provide product, unit and a positive quantity."},400,headers);
    const rows=await env.DB.prepare("SELECT l.*,s.stripe_account_id,s.status AS seller_status FROM listings l LEFT JOIN sellers s ON s.id=l.seller_id WHERE l.status='active' AND l.kind='supply' AND l.unit=? AND l.quantity>=? ORDER BY l.unit_price ASC LIMIT 250").bind(unit,qty).all();
    const matches=(rows.results||[]).map(r=>{const delivered=Number(r.unit_price||0)+Number(r.freight||0)/Math.max(1,Number(r.quantity));return {...publicRow(r),estimatedDeliveredUnit:delivered,matchScore:overlap(product,r.product)}}).filter(x=>x.matchScore>=0.25&&(!target||x.estimatedDeliveredUnit<=target)).sort((a,b)=>b.matchScore-a.matchScore||a.estimatedDeliveredUnit-b.estimatedDeliveredUnit).slice(0,30);
    return json({matches,disclaimer:"Indicative comparison only. Verify stock, specifications, freight, taxes and final written quote."},200,headers);
   }
   if(req.method==="POST"&&path==="/api/connect/onboard"){
    const b=await req.json(),company=clean(b.company,90),email=clean(b.email,150),accepted=b.acceptedCommission===true;
    if(!company||!validEmail(email)||!accepted)return json({error:"Business name, valid business email and acceptance of the 15% DealLink fee terms are required."},400,headers);
    if(!stripeReady(env))return json({error:"Test Stripe secret is not configured. Live payments remain disabled."},503,headers);
    const sellerId=crypto.randomUUID(),termsVersion="deallink-commission-15-v1",now=new Date().toISOString();
    const acctParams=new URLSearchParams();
    acctParams.set("country","US");acctParams.set("email",email);
    acctParams.set("business_profile[name]",company);
    acctParams.set("controller[fees][payer]","application");
    acctParams.set("controller[losses][payments]","application");
    acctParams.set("controller[stripe_dashboard][type]","express");
    acctParams.set("capabilities[transfers][requested]","true");
    const acct=await stripe(env,"/v1/accounts",acctParams);
    await env.DB.prepare("INSERT INTO sellers (id,company,email,stripe_account_id,status,commission_rate,terms_version,terms_accepted_at,created_at) VALUES (?,?,?,?,?,?,?,?,?)").bind(sellerId,company,email,acct.id,"onboarding",15,termsVersion,now,now).run();
    const base=clean(env.SITE_URL||origin||"https://example.invalid",300).replace(/\/$/,"");
    const linkParams=new URLSearchParams({account:acct.id,type:"account_onboarding",refresh_url:base+"/?connect=refresh&seller_id="+sellerId,return_url:base+"/?connect=return&seller_id="+sellerId});
    const link=await stripe(env,"/v1/account_links",linkParams);
    return json({ok:true,sellerId,onboardingUrl:link.url,livePaymentsEnabled:false},200,headers);
   }
   if(req.method==="GET"&&path==="/api/connect/status"){
    const sellerId=clean(url.searchParams.get("seller_id"),80);
    if(!sellerId)return json({error:"seller_id required"},400,headers);
    const seller=await env.DB.prepare("SELECT * FROM sellers WHERE id=?").bind(sellerId).first();
    if(!seller)return json({error:"Seller not found"},404,headers);
    const acct=await stripe(env,"/v1/accounts/"+encodeURIComponent(seller.stripe_account_id),null,"GET");
    const transfers=acct.capabilities?.transfers==="active";
    const active=!!acct.details_submitted&&transfers;
    await env.DB.prepare("UPDATE sellers SET status=?,details_submitted=?,transfers_enabled=?,updated_at=? WHERE id=?").bind(active?"active":"onboarding",acct.details_submitted?1:0,transfers?1:0,new Date().toISOString(),sellerId).run();
    return json({ok:true,status:active?"active":"onboarding",detailsSubmitted:!!acct.details_submitted,transfersEnabled:transfers},200,headers);
   }
   if(req.method==="POST"&&path==="/api/listings"){
    const b=await req.json(),kind=b.kind==="supply"?"supply":b.kind==="demand"?"demand":null;
    const company=clean(b.company,90),product=clean(b.product,120),location=clean(b.location,120),unit=clean(b.unit,30),email=clean(b.contactEmail,150);
    const quantity=Number(b.quantity),unitPrice=b.unitPrice===null||b.unitPrice===undefined?null:Number(b.unitPrice),target=b.target===null||b.target===undefined?null:Number(b.target),freight=Number(b.freight||0),freightBudget=b.freightBudget===null||b.freightBudget===undefined?null:Number(b.freightBudget);
    if(!kind||!company||!product||!location||!unit||!validEmail(email)||!Number.isFinite(quantity)||quantity<=0)return json({error:"Missing or invalid required business listing fields."},400,headers);
    if(kind==="supply"&&(!Number.isFinite(unitPrice)||unitPrice<0))return json({error:"Supplier unit price must be zero or greater."},400,headers);
    if(kind==="demand"&&target!==null&&(!Number.isFinite(target)||target<0))return json({error:"Target price is invalid."},400,headers);
    if(!Number.isFinite(freight)||freight<0)return json({error:"Freight must be zero or greater."},400,headers);
    let sellerId=null;
    if(kind==="supply"){
      sellerId=clean(b.sellerId,80);
      const seller=sellerId?await env.DB.prepare("SELECT * FROM sellers WHERE id=? AND status='active'").bind(sellerId).first():null;
      if(!seller)return json({error:"Supplier must complete Stripe Connect onboarding and accept the 15% commission terms before listing inventory."},400,headers);
    }
    const id=crypto.randomUUID(),created=new Date().toISOString();
    await env.DB.prepare("INSERT INTO listings (id,kind,company,product,quantity,unit,unit_price,target_price,freight,freight_budget,location,details,contact_email,status,created_at,seller_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .bind(id,kind,company,product,quantity,unit,unitPrice,target,freight,freightBudget,location,clean(b.details,1200),email,"pending",created,sellerId).run();
    return json({ok:true,id,status:"pending",message:"Submitted for review. It will appear publicly after approval."},201,headers);
   }
   if(req.method==="POST"&&path==="/api/checkout/create"){
    const b=await req.json(),listingId=clean(b.listingId,80),quantity=Number(b.quantity),buyerEmail=clean(b.buyerEmail,150);
    if(!listingId||!Number.isSafeInteger(quantity)||quantity<1)return json({error:"Select a valid listing and whole-number quantity."},400,headers);
    const listing=await env.DB.prepare("SELECT l.*,s.stripe_account_id,s.status AS seller_status,s.company AS seller_company FROM listings l JOIN sellers s ON s.id=l.seller_id WHERE l.id=? AND l.kind='supply' AND l.status='active' AND s.status='active' AND s.transfers_enabled=1").bind(listingId).first();
    if(!listing)return json({error:"This supplier offer is not available for checkout."},404,headers);
    if(quantity>Number(listing.quantity))return json({error:"Requested quantity exceeds available stock."},400,headers);
    if(buyerEmail&&!validEmail(buyerEmail))return json({error:"Buyer email is invalid."},400,headers);
    if(!stripeReady(env))return json({error:"Stripe test mode is not configured. Live payments are intentionally disabled."},503,headers);
    const subtotal=Math.round(quantity*Number(listing.unit_price)*100),freight=Math.round(Number(listing.freight||0)*100),commission=Math.round(subtotal*0.15),total=subtotal+freight;
    if(subtotal<50||total<50)return json({error:"Stripe Checkout requires at least $0.50 USD. Increase the order quantity or value."},400,headers);
    const orderId=crypto.randomUUID(),now=new Date().toISOString();
    await env.DB.prepare("INSERT INTO orders (id,listing_id,seller_id,quantity,subtotal_cents,freight_cents,commission_cents,total_cents,currency,status,connected_account_id,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").bind(orderId,listingId,listing.seller_id,quantity,subtotal,freight,commission,total,"usd","pending",listing.stripe_account_id,now).run();
    const site=clean(env.SITE_URL||origin,300).replace(/\/$/,"");
    const params=new URLSearchParams();
    params.set("mode","payment");params.set("success_url",site+"/?checkout=success&order_id="+orderId);params.set("cancel_url",site+"/?checkout=cancelled&order_id="+orderId);
    if(buyerEmail)params.set("customer_email",buyerEmail);
    params.set("line_items[0][quantity]","1");params.set("line_items[0][price_data][currency]","usd");params.set("line_items[0][price_data][unit_amount]",String(subtotal));params.set("line_items[0][price_data][product_data][name]",clean(listing.product+" - "+quantity+" "+listing.unit,250));params.set("line_items[0][price_data][product_data][description]","Bulk order from "+clean(listing.seller_company,100));
    let lineIndex=1;
    if(freight>0){params.set("line_items[1][quantity]","1");params.set("line_items[1][price_data][currency]","usd");params.set("line_items[1][price_data][unit_amount]",String(freight));params.set("line_items[1][price_data][product_data][name]","Estimated freight");lineIndex=2}
    params.set("payment_intent_data[application_fee_amount]",String(commission));
    params.set("payment_intent_data[transfer_data][destination]",listing.stripe_account_id);
    params.set("payment_intent_data[metadata][deallink_order_id]",orderId);
    params.set("metadata[deallink_order_id]",orderId);
    params.set("metadata[commission_rate]","15");
    params.set("metadata[commission_basis]","merchandise_subtotal_excluding_freight_and_tax");
    const session=await stripe(env,"/v1/checkout/sessions",params);
    await env.DB.prepare("UPDATE orders SET stripe_session_id=? WHERE id=?").bind(session.id,orderId).run();
    return json({ok:true,checkoutUrl:session.url,orderId,subtotalCents:subtotal,freightCents:freight,commissionCents:commission,totalCents:total,livePaymentsEnabled:false},200,headers);
   }
   if(path.startsWith("/api/admin/")){
    if(!authorized(req,env))return json({error:"Unauthorized"},401,headers);
    if(req.method==="GET"&&path==="/api/admin/pending"){
     const rows=await env.DB.prepare("SELECT * FROM listings WHERE status='pending' ORDER BY created_at ASC LIMIT 200").all();
     return json({listings:rows.results||[]},200,headers);
    }
    if(req.method==="POST"&&path==="/api/admin/review"){
     const b=await req.json(),id=clean(b.id,80),status=b.status==="active"?"active":b.status==="rejected"?"rejected":null;
     if(!id||!status)return json({error:"Provide listing id and status active or rejected."},400,headers);
     const result=await env.DB.prepare("UPDATE listings SET status=? WHERE id=? AND status='pending'").bind(status,id).run();
     return json({ok:true,changes:result.meta?.changes||0},200,headers);
    }
    if(req.method==="GET"&&path==="/api/admin/orders"){
     const rows=await env.DB.prepare("SELECT id,listing_id,seller_id,quantity,subtotal_cents,freight_cents,commission_cents,total_cents,currency,status,created_at,paid_at FROM orders ORDER BY created_at DESC LIMIT 250").all();
     return json({orders:rows.results||[]},200,headers);
    }
   }
   return json({error:"Not found"},404,headers);
  }catch(e){return json({error:"Request could not be processed.",detail:env.ENVIRONMENT==="development"?String(e.message):undefined},500,headers)}
 }
};
