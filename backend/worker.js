const cors = (origin) => ({
  "Access-Control-Allow-Origin": origin || "*",
  "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,Authorization",
  "Vary": "Origin"
});
const json = (data,status=200,headers={}) => new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8",...headers}});
const clean = (v,max=1200) => String(v??"").trim().slice(0,max);
const validEmail = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const publicRow = r => ({id:r.id,kind:r.kind,company:r.company,product:r.product,quantity:r.quantity,unit:r.unit,unitPrice:r.unit_price,target:r.target_price,freight:r.freight,freightBudget:r.freight_budget,location:r.location,details:r.details,createdAt:r.created_at});
const tokens = s => clean(s,160).toLowerCase().replace(/[^a-z0-9 ]/g," ").split(/\s+/).filter(x=>x.length>2);
const overlap = (a,b) => {const A=new Set(tokens(a)),B=new Set(tokens(b));if(!A.size||!B.size)return 0;let n=0;for(const x of A)if(B.has(x))n++;return n/Math.max(A.size,B.size)};
function authorized(req,env){const h=req.headers.get("Authorization")||"";return !!env.ADMIN_TOKEN&&h==="Bearer "+env.ADMIN_TOKEN}
export default {
 async fetch(req,env){
  const origin=req.headers.get("Origin")||"";
  const allowed=env.ALLOWED_ORIGIN||"*";
  const headers=cors(allowed==="*"?"*":(origin===allowed?origin:allowed));
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
  const url=new URL(req.url),path=url.pathname;
  if(!env.DB)return json({error:"Database binding DB is not configured."},500,headers);
  try{
   if(req.method==="GET"&&path==="/api/health")return json({ok:true,service:"KlubMoney DealLink API"},200,headers);
   if(req.method==="GET"&&path==="/api/listings"){
    const kind=url.searchParams.get("kind");
    const rows=kind==="supply"||kind==="demand"
      ?await env.DB.prepare("SELECT * FROM listings WHERE status='active' AND kind=? ORDER BY created_at DESC LIMIT 250").bind(kind).all()
      :await env.DB.prepare("SELECT * FROM listings WHERE status='active' ORDER BY created_at DESC LIMIT 250").all();
    return json({listings:(rows.results||[]).map(publicRow)},200,headers);
   }
   if(req.method==="GET"&&path==="/api/matches"){
    const product=clean(url.searchParams.get("product"),120),unit=clean(url.searchParams.get("unit"),30),qty=Number(url.searchParams.get("quantity")||0),target=Number(url.searchParams.get("target")||0);
    if(!product||!unit||qty<=0)return json({error:"Provide product, unit and a positive quantity."},400,headers);
    const rows=await env.DB.prepare("SELECT * FROM listings WHERE status='active' AND kind='supply' AND unit=? AND quantity>=? ORDER BY unit_price ASC LIMIT 250").bind(unit,qty).all();
    const matches=(rows.results||[]).map(r=>{const delivered=Number(r.unit_price||0)+Number(r.freight||0)/Math.max(1,Number(r.quantity));return {...publicRow(r),estimatedDeliveredUnit:delivered,matchScore:overlap(product,r.product)}}).filter(x=>x.matchScore>=0.25&&(!target||x.estimatedDeliveredUnit<=target)).sort((a,b)=>b.matchScore-a.matchScore||a.estimatedDeliveredUnit-b.estimatedDeliveredUnit).slice(0,30);
    return json({matches,disclaimer:"Indicative comparison only. Verify stock, specifications, freight, taxes and final written quote."},200,headers);
   }
   if(req.method==="POST"&&path==="/api/listings"){
    const b=await req.json(),kind=b.kind==="supply"?"supply":b.kind==="demand"?"demand":null;
    const company=clean(b.company,90),product=clean(b.product,120),location=clean(b.location,120),unit=clean(b.unit,30),email=clean(b.contactEmail,150);
    const quantity=Number(b.quantity),unitPrice=b.unitPrice===null||b.unitPrice===undefined?null:Number(b.unitPrice),target=b.target===null||b.target===undefined?null:Number(b.target),freight=Number(b.freight||0),freightBudget=b.freightBudget===null||b.freightBudget===undefined?null:Number(b.freightBudget);
    if(!kind||!company||!product||!location||!unit||!validEmail(email)||!Number.isFinite(quantity)||quantity<=0)return json({error:"Missing or invalid required business listing fields."},400,headers);
    if(kind==="supply"&&(!Number.isFinite(unitPrice)||unitPrice<0))return json({error:"Supplier unit price must be zero or greater."},400,headers);
    if(kind==="demand"&&target!==null&&(!Number.isFinite(target)||target<0))return json({error:"Target price is invalid."},400,headers);
    if(!Number.isFinite(freight)||freight<0)return json({error:"Freight must be zero or greater."},400,headers);
    const id=crypto.randomUUID(),created=new Date().toISOString();
    await env.DB.prepare("INSERT INTO listings (id,kind,company,product,quantity,unit,unit_price,target_price,freight,freight_budget,location,details,contact_email,status,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
      .bind(id,kind,company,product,quantity,unit,unitPrice,target,freight,freightBudget,location,clean(b.details,1200),email,"pending",created).run();
    return json({ok:true,id,status:"pending",message:"Submitted for review. It will appear publicly after approval."},201,headers);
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
   }
   return json({error:"Not found"},404,headers);
  }catch(e){return json({error:"Request could not be processed."},500,headers)}
 }
};
