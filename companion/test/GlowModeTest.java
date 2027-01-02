package app.morn.client;
public final class GlowModeTest {
    static void check(boolean value){if(!value)throw new AssertionError();}
    public static void main(String[] args){
        for(int m=0;m<4;m++){
            check(GlowMode.alpha(GlowMode.FULL,0,m,true)==255);
            check(GlowMode.alpha(GlowMode.OFF,18000,m,false)==0);
        }
        check(GlowMode.alpha(GlowMode.BLINK,0,0,false)==255);
        check(GlowMode.alpha(GlowMode.BLINK,18000,1600000000L,false)==0);
        check(GlowMode.alpha(GlowMode.BLINK,0,3200000000L,false)==255);
        check(GlowMode.alpha(GlowMode.BLINK,0,1600000000L,true)==255);
        check(GlowMode.alpha(GlowMode.NIGHT,6000,0,false)==0);
        check(GlowMode.alpha(GlowMode.NIGHT,18000,1600000000L,false)>0);
        for(int c=0;c<=4;c++)for(int h=0;h<=12;h++)for(int g=0;g<4;g++){
            int encoded=GlowMode.pack(c,h,g);
            check(GlowMode.valid(encoded)==(h!=0||g==0));
            check(GlowMode.cloak(encoded)==c&&GlowMode.halo(encoded)==h&&GlowMode.haloMode(encoded)==g);
        }
        check(!GlowMode.valid(-1)&&!GlowMode.valid(512)&&!GlowMode.valid(5)&&!GlowMode.valid(13<<3));
        System.out.println("Glow modes and cosmetic state validation passed.");
    }
}
