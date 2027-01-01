package app.morn.client;

// Wire IDs are immutable. A zero look is unequipped, not "glow off".
final class GlowMode {
    static final int NIGHT=0, FULL=1, BLINK=2, OFF=3, HALOS=12;
    static final String[] LABELS={"Night only","Full glow","Blinking","Off"};
    static int normalize(int mode){return mode>=NIGHT&&mode<=OFF?mode:NIGHT;}
    static int alpha(int mode,long day,long nanos,boolean reduced){
        return switch(normalize(mode)){
            case FULL -> 255;
            case BLINK -> reduced?255:Math.floorMod(nanos,3_200_000_000L)<1_600_000_000L?255:0;
            case OFF -> 0;
            default -> CapeMotion.moonAlpha(day,nanos,reduced);
        };
    }
    static int pack(int cloak,int halo,int haloMode){
        return cloak | (halo<<3) | (haloMode<<7);
    }
    static int cloak(int look){return look&7;}
    static int halo(int look){return (look>>3)&15;}
    static int haloMode(int look){return (look>>7)&3;}
    static boolean valid(int look){
        return look>=0 && look<512 && cloak(look)<=4 && halo(look)<=HALOS &&
            (halo(look)!=0 || haloMode(look)==0);
    }
}
