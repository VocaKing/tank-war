package com.vocaking.steelfront;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.LinearGradient;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.RadialGradient;
import android.graphics.RectF;
import android.graphics.Shader;
import android.graphics.Typeface;
import android.os.SystemClock;
import android.view.MotionEvent;
import android.view.View;
import java.util.Random;

/** Steel Front: FORGE / 02. Entirely original native vector cinematic. */
public final class ForgeIntroView extends View {
    private static final int INK=0xff080b0e, GOLD=0xffe6b76c;
    private static final float DURATION=3.55f;
    private final Paint p=new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path temp=new Path();
    private final RectF rect=new RectF();
    private final Typeface title=Typeface.create("sans-serif-condensed",Typeface.BOLD);
    private final Typeface mono=Typeface.create("monospace",Typeface.NORMAL);
    private final long start=SystemClock.uptimeMillis();
    private final boolean reduced=!ValueAnimator.areAnimatorsEnabled();
    private final float[] sx=new float[112], sy=new float[112], sl=new float[112], sa=new float[112];
    private final float[] angle=new float[104], velocity=new float[104], delay=new float[104], life=new float[104];
    private final float[] dustX=new float[48],dustY=new float[48],dustV=new float[48];
    private final Path plateOuter=path(-147,-61,-57,-103,-8,-78,-8,71,-49,109,-147,35);
    private final Path plateBevel=path(-141,-57,-57,-97,-15,-73,-15,68,-49,101,-141,32);
    private final Path plateFace=path(-126,-48,-58,-80,-31,-66,-31,60,-51,82,-126,24);
    private final Path faceInset=path(-116,-43,-58,-72,-40,-61,-40,56,-52,71,-116,20);
    private final Path crest=path(-31,-83,0,-99,31,-83,31,68,0,98,-31,68);
    private long fadeStart=-1;
    private boolean ready,slow,completed;
    private Runnable completion;
    public ForgeIntroView(Context context){
        super(context);setClickable(true);
        setContentDescription("Steel Front is starting. Tap to skip when ready.");
        Random r=new Random(0x53544632L);
        for(int i=0;i<sx.length;i++){
            sx[i]=-145+r.nextFloat()*122;sy[i]=-105+r.nextFloat()*211;
            sl[i]=2+r.nextFloat()*23;sa[i]=r.nextFloat();
        }
        for(int i=0;i<angle.length;i++){
            angle[i]=(float)(r.nextDouble()*Math.PI*2);
            velocity[i]=65+r.nextFloat()*255;delay[i]=r.nextFloat()*.22f;
            life[i]=.27f+r.nextFloat()*.82f;
        }
        for(int i=0;i<dustX.length;i++){
            dustX[i]=r.nextFloat()*1300-650;dustY[i]=r.nextFloat()*560-280;dustV[i]=4+r.nextFloat()*16;
        }
    }
    public void setCompletion(Runnable callback){completion=callback;}
    public boolean isReady(){return ready;}
    public void showSlow(){slow=true;invalidate();}
    public void markReady(){ready=true;setContentDescription("Steel Front garage ready. Tap to enter.");invalidate();if(reduced)reveal();}
    public void reveal(){if(fadeStart<0){fadeStart=SystemClock.uptimeMillis();invalidate();}}
    private static float clamp(float t){return Math.max(0,Math.min(1,t));}
    private static float smooth(float t){t=clamp(t);return t*t*(3-2*t);}
    private static float ease(float t){t=1-clamp(t);return 1-t*t*t;}
    private static int alpha(int color,float opacity){return (((int)(clamp(opacity)*255))<<24)|(color&0xffffff);}
    private static float pulse(float t,float center,float width){float q=(t-center)/width;return (float)Math.exp(-q*q);}
    private static Path path(float... v){Path p=new Path();p.moveTo(v[0],v[1]);for(int i=2;i<v.length;i+=2)p.lineTo(v[i],v[i+1]);p.close();return p;}
    private void color(int c){p.setShader(null);p.setColor(c);p.setStyle(Paint.Style.FILL);p.setStrokeWidth(1);}
    private void gradient(float x,float y,float x2,float y2,int[] colors,float[] stops){
        color(0xffffffff);p.setShader(new LinearGradient(x,y,x2,y2,colors,stops,Shader.TileMode.CLAMP));
    }
    private void radial(float x,float y,float radius,int[] colors){
        color(0xffffffff);p.setShader(new RadialGradient(x,y,radius,colors,null,Shader.TileMode.CLAMP));
    }
    private void poly(Canvas c,int col,float... v){
        color(col);temp.reset();temp.moveTo(v[0],v[1]);for(int i=2;i<v.length;i+=2)temp.lineTo(v[i],v[i+1]);temp.close();c.drawPath(temp,p);
    }
    private void line(Canvas c,float x,float y,float x2,float y2,int col,float width){
        color(col);p.setStrokeWidth(width);c.drawLine(x,y,x2,y2,p);
    }
    private void text(Canvas c,String value,float x,float y,float size,Typeface font,int col,float tracking){
        color(col);p.setTypeface(font);p.setTextSize(size);p.setTextAlign(Paint.Align.LEFT);
        float width=0;for(int i=0;i<value.length();i++)width+=p.measureText(value.substring(i,i+1));
        width+=tracking*Math.max(0,value.length()-1);
        float at=x-width/2;
        for(int i=0;i<value.length();i++){String ch=value.substring(i,i+1);c.drawText(ch,at,y,p);at+=p.measureText(ch)+tracking;}
    }

    private void backdrop(Canvas c,float t,float hw,float hh){
        radial(0,-42,Math.max(hw,hh),new int[]{0xff252f36,0xff11191f,INK});
        c.drawRect(-hw,-hh,hw,hh,p);
        float drift=(1-ease(t/2.8f))*25;
        c.save();c.translate(drift,0);
        // Oblique steel hangar ribs and a perspective floor.
        for(int i=-4;i<=4;i++){
            float x=i*155;
            poly(c,0xff10171c,x-17,-hh,x+10,-hh,x+120,hh,x+91,hh);
            line(c,x+10,-hh,x+120,hh,0x283f5059,1);
        }
        float horizon=38;
        for(int i=-9;i<=9;i++)line(c,i*17,horizon,i*125,hh,0x253f515c,.8f);
        for(int i=0;i<10;i++){float z=i/9f;float y=horizon+(hh-horizon)*z*z;line(c,-hw,y,hw,y,0x253f515c,.7f);}
        c.restore();
        // Distant armored silhouette is a designed atmospheric mark, not a vehicle model.
        c.save();c.translate(0,66);c.scale(1.6f,1.6f);
        poly(c,0xff11191e,-195,4,-156,-15,-82,-30,90,-30,157,-9,195,11,167,32,-169,32);
        poly(c,0xff19232a,-77,-31,-64,-62,58,-62,89,-29);
        poly(c,0xff19232a,52,-53,188,-71,194,-63,65,-45);
        for(int i=0;i<7;i++){color(0xff0d1418);c.drawCircle(-138+i*45,15,17,p);}
        line(c,-158,-17,-85,-31,0x42566a75,1);
        c.restore();
        // Two moving spotlights, held very low to avoid competing with the insignia.
        float lightX=-150+300*ease(t/3);
        radial(lightX,-110,260,new int[]{0x285b8ba0,0x10586c7b,0x00000000});c.drawRect(-hw,-hh,hw,hh,p);
        radial(-lightX,90,230,new int[]{0x236f4b2b,0x125e4029,0x00000000});c.drawRect(-hw,-hh,hw,hh,p);
        for(int i=0;i<dustX.length;i++){
            float x=dustX[i]+t*dustV[i]*.4f,y=dustY[i]-t*dustV[i];
            color(alpha(0xff9b8063,.10f+(i%4)*.025f));c.drawCircle(x,y,.7f+i%3*.3f,p);
        }
        // Dark vignette at the screen edges, composited over the environment.
        radial(0,0,Math.max(hw,hh)*1.05f,new int[]{0x00000000,0x16000000,0xbd000000});
        c.drawRect(-hw,-hh,hw,hh,p);
    }

    private void plate(Canvas c,boolean left,float t,float heat){
        float arrival=ease((t-(left?.33f:.52f))/.91f);
        float overshoot=(float)Math.sin(clamp((t-1.21f)/.28f)*Math.PI)*3.5f;
        float off=(1-arrival)*214-overshoot;
        c.save();c.translate(left?-off:off,(1-arrival)*(left?-35:31));c.rotate((left?-1:1)*(1-arrival)*13);
        c.scale(.36f+.64f*arrival,1);if(!left)c.scale(-1,1);
        // Extruded sidewalls cast an actual offset shadow with individually shaded faces.
        c.save();c.translate(8,9);color(0xff06090b);c.drawPath(plateOuter,p);c.restore();
        gradient(-150,-100,-12,105,new int[]{0xff303c43,0xff0b1115,0xff35434b,0xff11181c},null);c.drawPath(plateOuter,p);
        gradient(-145,-103,-15,108,new int[]{0xffd9e0e2,0xff71838e,0xff333f47,0xffa2adb0,0xff30383c},new float[]{0,.23f,.46f,.70f,1});
        c.drawPath(plateBevel,p);
        color(0xff10191f);c.drawPath(plateFace,p);
        gradient(-124,-80,-45,85,new int[]{0xff7b8a91,0xff3d4b54,0xff212b32,0xff4d5b61},null);
        c.drawPath(faceInset,p);
        c.save();c.clipPath(plateFace);
        // Fine directional milling texture and scattered edge wear are clipped to steel.
        for(int i=0;i<sx.length;i++){
            line(c,sx[i],sy[i],sx[i]+sl[i],sy[i]-sl[i]*.12f,alpha(i%3==0?0xff060a0c:0xffd1dcde,.035f+.12f*sa[i]),.55f+sa[i]*.45f);
        }
        float sweep=clamp((t-2.17f)/.83f);
        if(sweep>0&&sweep<1){
            float xx=-210+sweep*255;
            gradient(xx-44,0,xx+44,15,new int[]{0x00000000,0x7ad9e9ee,0x25e7c58c,0x00000000},new float[]{0,.43f,.65f,1});
            c.drawRect(-155,-115,-2,115,p);
        }
        c.restore();
        // Thin glancing highlight on machined chamfers.
        line(c,-141,-57,-57,-97,0xffc4cdd0,1.3f);
        line(c,-57,-97,-15,-73,0xff94a4ab,1.1f);
        line(c,-141,32,-49,101,0xff1a242a,2.2f);
        line(c,-126,-48,-58,-80,0x805f757e,1);
        for(int i=0;i<3;i++){
            float y=-29+i*21;
            color(0xff10171b);c.drawCircle(-134,y,4.6f,p);
            gradient(-137,y-4,-131,y+4,new int[]{0xffa5b0b6,0xff39454c,0xff182125},null);c.drawCircle(-134,y,3.5f,p);
            line(c,-136,y+1,-132,y-1,0xff13191c,1);
        }
        if(heat>.01)line(c,-8,-76,-8,68,alpha(GOLD,heat*.84f),2.2f);
        c.restore();
    }

    private void core(Canvas c,float t){
        float a=smooth((t-1.13f)/.29f);
        c.save();c.scale(.72f+.28f*a,.72f+.28f*a);
        // Central locking spine: recessed black metal with an inset brass crest.
        color(alpha(0xff060a0d,a));c.drawPath(crest,p);
        for(int i=0;i<3;i++){
            float y=-41+i*33;
            float k=smooth((t-1.35f-i*.09f)/.24f);
            c.save();c.translate(0,(1-k)*-17);
            poly(c,alpha(0xff0c1013,k),-34,y+4,0,y-13,34,y+4,34,y+25,0,y+9,-34,y+25);
            temp.reset();temp.moveTo(-30,y);temp.lineTo(0,y-14);temp.lineTo(30,y);
            temp.lineTo(30,y+17);temp.lineTo(0,y+3);temp.lineTo(-30,y+17);temp.close();
            gradient(0,y-15,0,y+18,new int[]{alpha(0xfff5de9b,k),alpha(0xffbe8b43,k),alpha(0xff715027,k),alpha(0xffd5ac63,k)},new float[]{0,.33f,.75f,1});
            c.drawPath(temp,p);
            line(c,-30,y,0,y-14,alpha(0xfff8dfaa,k),1.2f);line(c,0,y-14,30,y,alpha(0xffd8b475,k),1.1f);
            c.restore();
        }
        c.restore();
    }

    private void sparks(Canvas c,float t){
        for(int i=0;i<angle.length;i++){
            float age=t-1.38f-delay[i];
            if(age<=0||age>=life[i])continue;
            float f=1-age/life[i],dx=(float)Math.cos(angle[i]),dy=(float)Math.sin(angle[i]);
            float x=dx*velocity[i]*age,y=dy*velocity[i]*age+age*age*115;
            float trail=(5+velocity[i]*.045f)*f;
            line(c,x,y,x-dx*trail,y-(dy+.32f*age)*trail,alpha(i%4==0?0xffffeed0:0xffef9c4b,f*.86f),.55f+f*1.55f);
        }
    }

    @Override protected void onDraw(Canvas c){
        super.onDraw(c);
        if(getWidth()==0||getHeight()==0)return;
        long now=SystemClock.uptimeMillis();
        float t=reduced?DURATION:(now-start)/1000f;
        if(ready&&t>=DURATION&&fadeStart<0)reveal();
        float fade=fadeStart<0?0:smooth((now-fadeStart)/(reduced?1f:540f));
        if(fade>=1){if(!completed){completed=true;Runnable cb=completion;if(cb!=null)post(cb);}return;}
        int outer=c.save();
        if(fade>0)c.saveLayerAlpha(0,0,getWidth(),getHeight(),(int)(255*(1-fade)));
        c.drawColor(INK);
        float unit=Math.min(getWidth()/940f,getHeight()/510f);
        c.translate(getWidth()*.5f,getHeight()*.5f);c.scale(unit,unit);
        float hw=getWidth()/(2*unit),hh=getHeight()/(2*unit);
        float sceneT=Math.min(t,DURATION);
        backdrop(c,sceneT,hw,hh);
        // Establishing shot: two foreground steel shutters slide away from the forge.
        float open=ease((sceneT-.08f)/.85f);
        if(open<1){
            for(int side:new int[]{-1,1}){
                c.save();c.scale(side,1);c.translate(open*(hw+230),0);
                poly(c,0xff12191e,-38,-hh,hw+230,-hh,hw+230,hh,-91,hh);
                poly(c,0xff36434a,-38,-hh,-23,-hh,-76,hh,-91,hh);
                line(c,-23,-hh,-76,hh,0xff718087,1.6f);c.restore();
            }
        }
        float insignia=smooth((sceneT-.12f)/.55f);
        float hit=pulse(sceneT,1.42f,.13f);
        c.save();c.translate(0,-43);
        float zoom=.88f+.12f*ease(sceneT/2.5f)+.035f*hit;
        c.scale(zoom,zoom);
        radial(0,3,185,new int[]{alpha(0xffd5a367,.12f+hit*.28f),0x183b4650,0x00000000});c.drawCircle(0,0,185,p);
        // Precision-machined ring segments rotate subtly during assembly.
        c.save();c.rotate((1-ease(sceneT/2.5f))*-18);
        rect.set(-171,-171,171,171);color(alpha(0xff6f8793,.4f*insignia));p.setStyle(Paint.Style.STROKE);p.setStrokeWidth(.85f);
        c.drawOval(rect,p);
        for(int i=0;i<60;i++){
            c.save();c.rotate(i*6);line(c,0,-171,0,i%5==0?-158:-166,alpha(0xff9bafb9,insignia*(i%5==0?.55f:.22f)),i%5==0?1.1f:.6f);c.restore();
        }
        c.restore();
        line(c,-315,0,-181,0,alpha(0xff73848e,.38f*insignia),.8f);
        line(c,181,0,315,0,alpha(0xff73848e,.38f*insignia),.8f);
        text(c,"SF // 02",-273,-12,10,mono,alpha(0xffb4c0c6,.60f*insignia),1);
        text(c,"STEEL ALLOY",273,-12,10,mono,alpha(0xffb4c0c6,.60f*insignia),1);
        plate(c,true,sceneT,hit);plate(c,false,sceneT,hit);core(c,sceneT);
        if(hit>.005){
            radial(0,0,95,new int[]{alpha(0xffffd99d,hit*.42f),alpha(0xffffa34b,hit*.14f),0x00ffaa55});c.drawCircle(0,0,95,p);
        }
        if(!reduced)sparks(c,sceneT);
        c.restore();
        // Title is stamped in two phases, with an extruded shadow and light sweep.
        float titleIn=smooth((sceneT-1.67f)/.65f), titleY=146+(1-titleIn)*16;
        text(c,"STEEL FRONT",0,titleY+3,55,title,alpha(0xff030609,titleIn),5.8f);
        text(c,"STEEL FRONT",0,titleY,55,title,alpha(0xffdde4e6,titleIn),5.8f);
        float sw=clamp((sceneT-2.34f)/.82f);
        if(sw>0&&sw<1&&!reduced){
            c.save();c.clipRect(-330+sw*570,titleY-55,-275+sw*570,titleY+6);
            text(c,"STEEL FRONT",0,titleY,55,title,0xfff6d398,5.8f);c.restore();
        }
        float sub=smooth((sceneT-2.12f)/.53f);
        line(c,-171*sub,160,171*sub,160,alpha(GOLD,.8f*sub),1);
        text(c,"F O R G E D   I N   S T E E L",0,180,11,mono,alpha(0xffaeb9bf,sub),.8f);
        // Real readiness, never a fake numeric loading percentage.
        String status=ready?"GARAGE READY  /  TAP TO ENTER":slow?"STILL INITIALIZING GARAGE...":"INITIALIZING GARAGE";
        text(c,status,0,hh-19,10,mono,0xffa2b0b8,.9f);
        float by=hh-36;
        line(c,-99,by,99,by,0xff28343d,2);
        if(ready)line(c,-99,by,99,by,GOLD,2);
        else {
            float travel=reduced?.5f:(float)((Math.sin(t*2.8)+1)*.5);
            float x=-99+travel*147;line(c,x,by,x+51,by,GOLD,2);
        }
        c.restoreToCount(outer);
        // Stop expensive full-rate drawing after the cinematic while loading.
        if(!completed&&isShown()){
            if(fadeStart>=0||(!reduced&&t<DURATION))postInvalidateOnAnimation();
            else postInvalidateDelayed(100);
        }
    }
    @Override public boolean onTouchEvent(MotionEvent e){
        if(e.getAction()==MotionEvent.ACTION_UP){performClick();if(ready)reveal();}
        return true;
    }
    @Override public boolean performClick(){super.performClick();return true;}
}
