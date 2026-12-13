// Orthographic framing of the real vehicle within the free showroom region.
export function showroomFrustum(width,height,stage,radius=6.8,vertical=3.8){
 const w=Math.max(1,width),h=Math.max(1,height);
 const l=Math.max(0,Math.min(w-1,stage.left)),r=Math.max(l+1,Math.min(w,stage.right));
 const t=Math.max(0,Math.min(h-1,stage.top)),b=Math.max(t+1,Math.min(h,stage.bottom));
 const scale=Math.max(2*radius/(r-l),2*vertical/(b-t));
 const cx=(l+r)/2,cy=(t+b)/2;
 return {left:-cx*scale,right:(w-cx)*scale,top:cy*scale,bottom:-(h-cy)*scale};
}
