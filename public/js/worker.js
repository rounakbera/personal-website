import{w as s}from"./shared.js";addEventListener("message",({data:{id:t,job:a}})=>{try{let{out:e,moved:o}=s(a);postMessage({id:t,out:e},o)}catch(e){postMessage({id:t,error:String(e&&e.stack||e)})}});
