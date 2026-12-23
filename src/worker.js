const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{"content-type":"application/json; charset=utf-8","cache-control":"no-store"}});
const clean=(v,max=1200)=>String(v??"").trim().slice(0,max);
async function body(req){try{return await req.json()}catch{return null}}
export default {
 async fetch(request,env){
  const url=new URL(request.url),path=url.pathname,method=request.method;
  if(path.startsWith("/api/")){
   if(method==="OPTIONS")return new Response(null,{status:204,headers:{"access-control-allow-origin":"*","access-control-allow-methods":"GET,POST,OPTIONS","access-control-allow-headers":"content-type"}});
   if(!env.DB)return json({error:"Database is not configured."},503);
   try{
    if(path==="/api/listings"&&method==="GET"){
     const {results=[]}=await env.DB.prepare("SELECT id,seller,product,category,quantity,price,location,details,created_at FROM listings WHERE status='active' ORDER BY created_at DESC LIMIT 100").all();
     return json({listings:results});
    }
    if(path==="/api/listings"&&method==="POST"){
     const x=await body(request);if(!x)return json({error:"Invalid JSON"},400);
     const v={id:crypto.randomUUID(),seller:clean(x.seller,100),product:clean(x.product,120),category:clean(x.category,80),quantity:clean(x.quantity,80),price:Number(x.price),location:clean(x.location,120),details:clean(x.details,1200)};
     if(!v.seller||!v.product||!v.quantity||!v.location||!Number.isFinite(v.price)||v.price<=0)return json({error:"Required fields or price are invalid."},400);
     await env.DB.prepare("INSERT INTO listings(id,seller,product,category,quantity,price,location,details,status) VALUES(?,?,?,?,?,?,?,?, 'active')").bind(v.id,v.seller,v.product,v.category,v.quantity,v.price,v.location,v.details).run();
     return json({ok:true,id:v.id},201);
    }
    if(path==="/api/requests"&&method==="POST"){
     const x=await body(request);if(!x)return json({error:"Invalid JSON"},400);
     const v={id:crypto.randomUUID(),buyer:clean(x.buyer,100),product:clean(x.product,120),quantity:clean(x.quantity,80),price:x.price==null?null:Number(x.price),location:clean(x.location,120),details:clean(x.details,1200)};
     if(!v.buyer||!v.product||!v.quantity||!v.location||(v.price!==null&&(!Number.isFinite(v.price)||v.price<=0)))return json({error:"Required fields or price are invalid."},400);
     await env.DB.prepare("INSERT INTO buyer_requests(id,buyer,product,quantity,target_price,location,details,status) VALUES(?,?,?,?,?,?,?,'open')").bind(v.id,v.buyer,v.product,v.quantity,v.price,v.location,v.details).run();
     return json({ok:true,id:v.id},201);
    }
    if(path==="/api/health"&&method==="GET")return json({ok:true,service:"DealLink API",payments:"disabled"});
    return json({error:"Not found"},404);
   }catch(e){return json({error:"Request could not be completed."},500)}
  }
  if(env.ASSETS)return env.ASSETS.fetch(request);
  return new Response("DealLink assets are not configured.",{status:503});
 }
};