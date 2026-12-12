package com.vocaking.steelfront;

import android.animation.ValueAnimator;
import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Color;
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

/** Original, resolution-independent Steel Front cold-start title sequence. */
public final class ForgeIntroView extends View {
    private static final int GOLD = 0xffd9b273, INK = 0xff090d10;
    private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
    private final Path shape = new Path();
    private final RectF rect = new RectF();
    private final Typeface title = Typeface.create("sans-serif-condensed", Typeface.BOLD);
    private final Typeface mono = Typeface.create("monospace", Typeface.NORMAL);
    private final float[] sparkAngle = new float[56], sparkSpeed = new float[56], sparkDelay = new float[56];
    private final long start = SystemClock.uptimeMillis();
    private final boolean reduced = !ValueAnimator.areAnimatorsEnabled();
    private long fadeStart = -1;
    private boolean ready, slow, completed;
    private Runnable completion;

    public ForgeIntroView(Context context) {
        super(context);
        setClickable(true);
        setContentDescription("Steel Front. Starting game. Tap to skip once ready.");
        Random rng = new Random(0x53544545L);
        for (int i=0;i<sparkAngle.length;i++) {
            sparkAngle[i]=(float)(rng.nextDouble()*Math.PI*2);
            sparkSpeed[i]=30+rng.nextFloat()*150;
            sparkDelay[i]=rng.nextFloat()*0.37f;
        }
    }
    public void setCompletion(Runnable callback) { completion=callback; }
    public boolean isReady() { return ready; }
    public void showSlow() { slow=true; invalidate(); }
    public void markReady() {
        ready=true; invalidate();
        if (reduced) reveal();
    }
    public void reveal() {
        if (fadeStart<0) { fadeStart=SystemClock.uptimeMillis(); invalidate(); }
    }
    private static float clamp(float t) { return Math.max(0,Math.min(1,t)); }
    private static float smooth(float t) { t=clamp(t);return t*t*(3-2*t); }
    private void color(int c) { p.setShader(null);p.setColor(c);p.setStyle(Paint.Style.FILL);p.setStrokeWidth(1); }
    private void poly(Canvas c,float... xy) {
        shape.reset();shape.moveTo(xy[0],xy[1]);
        for(int i=2;i<xy.length;i+=2)shape.lineTo(xy[i],xy[i+1]);
        shape.close();c.drawPath(shape,p);
    }
    private void line(Canvas c,float x,float y,float x2,float y2,int col,float width) {
        color(col);p.setStrokeWidth(width);c.drawLine(x,y,x2,y2,p);
    }
    private void lettering(Canvas c,String text,float x,float y,float size,Typeface font,int col,float spacing) {
        color(col);p.setTypeface(font);p.setTextSize(size);p.setTextAlign(Paint.Align.LEFT);
        float total=p.measureText(text)+spacing*Math.max(0,text.length()-1);
        float at=x-total/2;
        for(int i=0;i<text.length();i++){
            String ch=text.substring(i,i+1);c.drawText(ch,at,y,p);at+=p.measureText(ch)+spacing;
        }
    }
    private void plate(Canvas c,boolean left,float offset) {
        c.save();c.translate(left?-offset:offset,0);if(!left)c.scale(-1,1);
        // Each half has a cut shoulder, stepped bevel and interlocking central ridge.
        color(0xff13191d);
        poly(c,-139,-64,-35,-101,-3,-76,-3,72,-45,105,-139,36);
        p.setShader(new LinearGradient(-135,-95,-15,100,
            new int[]{0xffbbc5c8,0xff69777f,0xff303b43,0xff8e9ba2,0xff293139},
            new float[]{0,.23f,.52f,.76f,1},Shader.TileMode.CLAMP));
        poly(c,-129,-59,-36,-90,-9,-71,-9,68,-45,94,-129,30);
        color(0xff1b252b);poly(c,-111,-49,-39,-72,-24,-61,-24,61,-46,78,-111,22);
        p.setShader(new LinearGradient(-110,-60,-32,82,new int[]{0xff8e9b9e,0xff424f56,0xff1d272c},null,Shader.TileMode.CLAMP));
        poly(c,-104,-44,-40,-65,-30,-58,-30,57,-46,70,-104,18);
        color(0xffd0b177);poly(c,-129,-59,-36,-90,-9,-71,-15,-68,-37,-82,-124,-54);
        color(0xff151d21);poly(c,-104,-44,-97,-40,-97,16,-46,64,-46,70,-104,18);
        // Recessed armor bolts with small grazing highlights.
        for(int i=0;i<3;i++){
            float yy=-29+i*19; color(0xff182126); c.drawCircle(-116,yy,3.4f,p);
            color(0xff879298);c.drawCircle(-116.5f,yy-0.8f,1.5f,p);
        }
        c.restore();
    }

    @Override protected void onDraw(Canvas c) {
        super.onDraw(c);
        long now=SystemClock.uptimeMillis();
        float t=reduced?3f:(now-start)/1000f;
        if(ready && t>=2.85f && fadeStart<0) reveal();
        float fade=fadeStart<0?0:clamp((now-fadeStart)/(reduced?1f:380f));
        if(fade>=1f) {
            if(!completed){completed=true;Runnable cb=completion;if(cb!=null)post(cb);}
            return;
        }
        int save=c.saveLayerAlpha(0,0,getWidth(),getHeight(),(int)(255*(1-fade)));
        color(INK);c.drawColor(INK);
        float unit=Math.min(getWidth()/900f,getHeight()/490f);
        c.translate(getWidth()/2f,getHeight()/2f);c.scale(unit,unit);
        float hw=getWidth()/(2f*unit),hh=getHeight()/(2f*unit);
        p.setShader(new RadialGradient(0,-36,Math.max(hw,hh),new int[]{0xff29343b,0xff10181d,INK},null,Shader.TileMode.CLAMP));
        c.drawRect(-hw,-hh,hw,hh,p);
        // Fine grid and blueprint construction lines, softly receding into darkness.
        for(float x=-hw;x<hw;x+=32)line(c,x,-hh,x,hh,0x182e4751,.7f);
        for(float y=-hh;y<hh;y+=32)line(c,-hw,y,hw,y,0x182e4751,.7f);
        for(int i=0;i<12;i++){
            float x=-390+i*70;line(c,x,-180,x+180,180,0x102e4751,1);
        }
        color(0xff52616a);p.setStyle(Paint.Style.STROKE);p.setStrokeWidth(1);
        rect.set(-174,-151,174,146);c.drawOval(rect,p);
        for(int i=0;i<48;i++){
            c.save();c.rotate(i*7.5f,0,-3);line(c,0,-151,0,i%4==0?-140:-146,0x805a6970,1);c.restore();
        }
        line(c,-320,-40,-180,-40,0x806a7b83,1);
        line(c,180,-40,320,-40,0x806a7b83,1);
        lettering(c,"S F / 0 1",-297,-50,9,mono,0xff85949d,.9f);
        lettering(c,"A R M O U R",297,-50,9,mono,0xff85949d,.9f);
        c.save();c.translate(0,-35);
        float assembly=smooth((t-.18f)/1.02f);
        float offset=(1-assembly)*155;
        plate(c,true,offset);plate(c,false,offset);
        // Interlocking chevrons in the centre replace a generic shield or tank clipart.
        float centre=smooth((t-.9f)/.42f);
        c.save();c.scale(.75f+.25f*centre,.75f+.25f*centre);
        color(((int)(centre*255)<<24)|0x00d7b275);
        poly(c,-31,-34,0,-48,31,-34,31,-16,0,-30,-31,-16);
        poly(c,-31,-5,0,-19,31,-5,31,13,0,-1,-31,13);
        poly(c,-31,24,0,10,31,24,31,42,0,28,-31,42);
        c.restore();
        float pulse=(float)Math.exp(-Math.pow((t-1.22f)/.14f,2));
        if(pulse>.01){
            p.setShader(new RadialGradient(0,0,92,new int[]{((int)(pulse*135)<<24)|0xffc477,0x00ffc477},null,Shader.TileMode.CLAMP));
            c.drawCircle(0,0,92,p);
        }
        // Short individual weld sparks; no full-screen flash.
        if(!reduced) for(int i=0;i<sparkAngle.length;i++){
            float age=t-1.10f-sparkDelay[i];
            if(age<=0 || age>.65f)continue;
            float f=1-age/.65f,dx=(float)Math.cos(sparkAngle[i]),dy=(float)Math.sin(sparkAngle[i]);
            float x=dx*sparkSpeed[i]*age,y=dy*sparkSpeed[i]*age+age*age*85;
            line(c,x,y,x-dx*(4+f*6),y-dy*(4+f*6),((int)(f*210)<<24)|0x00efba78,1.2f);
        }
        c.restore();
        float titleIn=smooth((t-1.22f)/.50f);
        int alpha=(int)(255*titleIn);
        float titleY=136+(1-titleIn)*9;
        lettering(c,"STEEL FRONT",0,titleY,53,title,(alpha<<24)|0x00d9e0e0,5.5f);
        // A moving warm highlight confined to the title glyphs.
        float sweep=clamp((t-1.70f)/.80f);
        if(sweep>0&&sweep<1&&!reduced){
            c.save();c.clipRect(-330+sweep*570, titleY-55,-265+sweep*570,titleY+5);
            lettering(c,"STEEL FRONT",0,titleY,53,title,0xffe8bd7d,5.5f);c.restore();
        }
        line(c,-168,151,168,151,(alpha<<24)|0x00b2925b,1);
        lettering(c,"F O R G E D   I N   S T E E L",0,171,12,mono,(alpha<<24)|0x008c9ba1,1);
        String status=ready?"GARAGE READY  /  TAP TO SKIP":slow?"STILL INITIALIZING GARAGE...":"INITIALIZING GARAGE";
        lettering(c,status,0,hh-24,10,mono,0xff92a1aa,1);
        float barY=hh-44;
        line(c,-84,barY,84,barY,0xff344049,2);
        if(ready)line(c,-84,barY,84,barY,GOLD,2);
        else {
            float travel=reduced?.5f:(float)((Math.sin(t*3)+1)*.5);
            float x=-84+travel*124;
            line(c,x,barY,x+44,barY,GOLD,2);
        }
        c.restoreToCount(save);
        if(!completed && (fadeStart>=0 || !reduced || !ready)) postInvalidateDelayed(reduced?100:16);
    }
    @Override public boolean onTouchEvent(MotionEvent e) {
        if(e.getAction()==MotionEvent.ACTION_UP){performClick();if(ready)reveal();}
        return true;
    }
    @Override public boolean performClick(){super.performClick();return true;}
}
