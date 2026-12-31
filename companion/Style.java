package app.morn.client;

import net.minecraft.client.gui.GuiGraphicsExtractor;

/** Purely visual settings. Chunk meshing reads the preset on worker threads. */
public final class Style {
    private Style(){}
    private static volatile int preset=1;
    static final int[] ACCENTS={0xffff699e,0xffffc553,0xff55e2bf,0xffb8a1ff};
    static int accent=ACCENTS[0];
    static boolean instant;
    static void configure(Morn.Wallet wallet){
        preset=wallet.colours;
        accent=ACCENTS[wallet.accent];
        instant=wallet.instantMotion;
    }
    private static int bound(int c){ return Math.max(0,Math.min(c,255)); }
    public static int terrain(int argb,boolean water){
        int mode=preset;
        if(mode==0)return argb;
        int r=(argb>>16)&255,g=(argb>>8)&255,b=argb&255;
        int high=Math.max(Math.max(r,g),b),lo=Math.min(Math.min(r,g),b);
        int chroma=high-lo;
        // Avoid tinting snow, grey modded blocks, black or white. Ease off on saturated biomes.
        if(chroma<5)return argb;
        int strength=mode*(32-chroma/12);
        int luma=(54*r+183*g+19*b)>>8;
        int lift=mode*Math.min(24,chroma)/4;
        int cyan=water && b>r?Math.min(18,(b-r)/8)*mode:0;
        int green=!water && g>r?Math.min(6,(g-r)/8)*mode:0;
        int nr=bound(r+((r-luma)*strength/256)-green-cyan/4);
        int ng=bound(g+((g-luma)*strength/256)+lift+cyan);
        int nb=bound(b+((b-luma)*strength/256)+lift+green);
        return (argb&0xff000000)|(nr<<16)|(ng<<8)|nb;
    }
    /** Deepen a blue daylight sky smoothly without altering dusk, storms, or ambient light. */
    public static org.joml.Vector3fc sky(org.joml.Vector3fc colour){
        int mode=preset;
        if(colour==null || mode==0)return colour;
        float r=colour.x(),g=colour.y(),b=colour.z();
        float daylight=Math.clamp((b-.26f)*1.7f,0,1);
        float blue=Math.clamp((b-Math.max(r,g))*4f,0,1);
        float q=mode*daylight*blue;
        if(q<=0)return colour;
        return new org.joml.Vector3f(r*(1-.12f*q),g*(1-.025f*q),b);
    }
    public static final class Ease {
        private float value;
        private long last=Long.MIN_VALUE;
        float step(float target,int ms,long now){
            long dt=now-last;
            if(instant || last==Long.MIN_VALUE || dt<0 || dt>250_000_000L)value=target;
            else value+=(target-value)*(float)-Math.expm1(-dt/(ms*1_000_000d));
            if(Math.abs(value-target)<0.002)value=target;
            last=now;
            return value;
        }
        public float follow(float target,int ms){return step(target,ms,System.nanoTime());}
        float hover(boolean hot){return follow(hot?1:0,hot?45:82);}
    }
    static int mix(int a,int b,float t){
        int n=Math.round(t*256),m=256-n;
        return 0xff000000|((((a&0xff00ff)*m+(b&0xff00ff)*n)>>>8)&0xff00ff)|
              ((((a&0xff00)*m+(b&0xff00)*n)>>>8)&0xff00);
    }
    /** Rasterise only corners and one centre strip. Coordinates use GUI scale. */
    public static void round(GuiGraphicsExtractor g,int x,int y,int w,int h,int r,int argb){
        if(w<1||h<1||(argb>>>24)==0)return;
        r=Math.min(r,Math.min(w,h)/2);
        for(int i=0;i<r;i++){
            double dy=r-i-.5;
            int pad=(int)Math.round(r-Math.sqrt(r*r-dy*dy));
            g.fill(x+pad,y+i,x+w-pad,y+i+1,argb);
            g.fill(x+pad,y+h-i-1,x+w-pad,y+h-i,argb);
        }
        if(h>2*r)g.fill(x,y+r,x+w,y+h-r,argb);
    }
}
