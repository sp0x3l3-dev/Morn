package app.morn.client;

import java.util.Arrays;

/** Original Morn choreography. Angles are in degrees; time is in game ticks. */
public final class EmoteMotion {
    private EmoteMotion() {}
    public enum Effect { NONE, SPARK, CONFETTI, ORBIT, BEAT }
    public enum Prop { NONE, WAND, LANTERN, MARACA }
    // head pitch/yaw, torso pitch/roll, right arm pitch/roll, left arm pitch/roll,
    // right leg pitch/roll, left leg pitch/roll. Additive to the normal player pose.
    public record Frame(int tick, float[] angles) {
        public Frame { if(angles.length!=12)throw new IllegalArgumentException("12 channels"); }
    }
    public record Clip(String name,int duration,boolean loop,Effect effect,Prop prop,int[] cues,Frame[] frames) {
        public float[] sample(float elapsed){
            float t=loop?Math.max(0,elapsed)%duration:Math.max(0,Math.min(duration,elapsed));
            int i=0;
            while(i+1<frames.length-1 && t>frames[i+1].tick)i++;
            Frame a=frames[i],b=frames[i+1];
            float u=(t-a.tick)/(b.tick-a.tick);
            u=u*u*(3-2*u);
            float[] result=new float[12];
            for(int j=0;j<12;j++)result[j]=(a.angles[j]+(b.angles[j]-a.angles[j])*u)*(float)(Math.PI/180);
            return result;
        }
        public boolean cue(int elapsed){
            return Arrays.binarySearch(cues,loop?Math.floorMod(elapsed,duration):elapsed)>=0;
        }
    }
    private static Frame f(int tick,float... angles){return new Frame(tick,angles);}
    private static Frame z(int tick){return f(tick,new float[12]);}
    private static Clip clip(String name,int duration,boolean loop,Effect fx,Prop prop,int[] cues,Frame... frames){
        return new Clip(name,duration,loop,fx,prop,cues,frames);
    }
    public static final Clip[] CLIPS={
        clip("Hello!",48,false,Effect.SPARK,Prop.NONE,new int[]{12},
            z(0),f(8,0,-8,0,-6,-145,32,15,-4,0,-3,0,3),
            f(16,-4,6,0,5,-138,65,6,-6,0,-3,0,3),
            f(24,0,-8,0,-6,-145,27,15,-4,0,-3,0,3),
            f(32,-4,4,0,4,-138,63,6,-6,0,-3,0,3),z(48)),
        clip("Victory burst",64,false,Effect.CONFETTI,Prop.NONE,new int[]{16,36},
            z(0),f(12,12,0,18,0,-22,-12,-22,12,15,-8,15,8),
            f(18,-12,0,-9,0,-165,-21,-165,21,-12,-12,-12,12),
            f(29,-5,-12,0,-9,-152,-36,-35,15,12,-6,-17,4),
            f(39,-5,12,0,9,-35,-15,-152,36,-17,-4,12,6),z(64)),
        clip("Moon bounce",40,true,Effect.BEAT,Prop.NONE,new int[]{0,10,20,30},
            f(0,0,0,4,0,-30,-18,-30,18,8,-7,8,7),
            f(10,-8,-10,-6,-12,-85,-21,30,33,-28,-10,15,8),
            f(20,0,0,4,0,-30,-18,-30,18,8,-7,8,7),
            f(30,-8,10,-6,12,30,-33,-85,21,15,-8,-28,10),
            f(40,0,0,4,0,-30,-18,-30,18,8,-7,8,7)),
        clip("Stargazer",100,false,Effect.ORBIT,Prop.LANTERN,new int[]{20,60},
            z(0),f(20,-24,18,-5,6,-60,-35,-14,10,0,-5,0,5),
            f(40,-34,-5,-9,-4,-105,-20,-24,28,0,-5,0,5),
            f(65,-20,-22,-5,-7,-70,-26,-18,14,0,-5,0,5),
            f(85,-10,0,0,0,-35,-20,-10,10,0,-5,0,5),z(100)),
        clip("Rose salute",56,false,Effect.SPARK,Prop.NONE,new int[]{14},
            z(0),f(12,-8,-8,0,-4,-120,48,-8,5,0,-3,0,3),
            f(25,5,6,12,5,-92,60,-16,10,10,-3,10,3),
            f(36,12,0,24,0,-44,24,-28,24,6,-3,6,3),z(56)),
        clip("Comet spell",80,false,Effect.ORBIT,Prop.WAND,new int[]{20,42,58},
            z(0),f(15,4,-18,7,-14,-65,-55,-22,10,14,-10,-9,8),
            f(32,-12,0,-6,6,-149,-15,-50,35,-5,-5,8,9),
            f(48,-8,22,1,13,-90,58,-35,22,-12,-7,14,10),
            f(62,6,0,12,-4,-38,-22,-66,35,9,-4,9,4),z(80)),
        clip("Festival shake",40,true,Effect.BEAT,Prop.MARACA,new int[]{0,10,20,30},
            f(0,3,-12,4,-8,-62,-27,-20,19,15,-8,-12,7),
            f(10,-8,0,-8,0,-118,-48,-65,33,-12,-7,-12,7),
            f(20,3,12,4,8,-62,-27,-100,40,-12,-7,15,8),
            f(30,-8,0,-8,0,-118,-48,-65,33,-12,-7,-12,7),
            f(40,3,-12,4,-8,-62,-27,-20,19,15,-8,-12,7)),
        clip("Deep bow",60,false,Effect.NONE,Prop.NONE,new int[]{30},
            z(0),f(18,15,0,35,0,-30,12,-30,-12,-8,-3,-8,3),
            f(30,20,0,60,0,-34,20,-34,-20,-15,-3,-15,3),
            f(42,15,0,35,0,-30,12,-30,-12,-8,-3,-8,3),z(60)),
        clip("Lantern sway",96,false,Effect.ORBIT,Prop.LANTERN,new int[]{18,42,70},
            z(0),f(16,-8,-22,4,-14,-72,-42,-30,18,5,-6,-8,9),
            f(32,-26,14,-8,13,-112,-15,-45,39,-11,-8,13,6),
            f(48,-10,23,2,15,-73,42,-15,32,14,-5,-9,8),
            f(70,-20,-18,-8,-12,-120,-26,-42,25,-10,-9,12,7),
            f(84,0,5,8,3,-40,-18,-20,8,4,-3,4,3),z(96)),
        clip("Meteor cheer",72,false,Effect.CONFETTI,Prop.NONE,new int[]{22,46},
            z(0),f(10,12,-18,21,-16,-35,-60,-20,31,20,-11,12,9),
            f(22,-18,10,-12,9,-168,-12,-132,30,-17,-9,-3,8),
            f(34,6,20,12,14,-35,-32,-105,46,22,-10,-13,9),
            f(46,-16,-15,-12,-10,-136,-40,-168,16,-4,-10,-18,10),
            f(60,4,0,8,0,-60,-25,-60,25,7,-5,7,5),z(72)),
        clip("Clockwork hop",48,true,Effect.BEAT,Prop.NONE,new int[]{0,12,24,36},
            f(0,0,-12,5,-4,-72,-48,-18,32,-14,-9,19,7),
            f(6,-6,0,-5,8,-120,-31,-38,22,12,-8,-26,9),
            f(12,0,12,5,4,-18,-32,-72,48,19,-7,-14,9),
            f(18,-6,0,-5,-8,-38,-22,-120,31,-26,-9,12,8),
            f(24,0,-12,5,-4,-72,-48,-18,32,-14,-9,19,7),
            f(36,-7,12,-5,8,-18,-32,-72,48,19,-7,-14,9),
            f(48,0,-12,5,-4,-72,-48,-18,32,-14,-9,19,7)),
        clip("Prism spell",104,false,Effect.ORBIT,Prop.WAND,new int[]{24,50,78},
            z(0),f(18,4,-24,10,-15,-46,-55,-30,25,14,-11,-10,7),
            f(36,-23,15,-14,11,-160,-18,-70,48,-13,-9,12,8),
            f(50,-12,-12,-5,-15,-112,45,-45,45,13,-8,-11,9),
            f(68,-16,25,-10,16,-155,-30,-95,39,-9,-12,13,7),
            f(84,8,0,12,0,-72,-29,-40,25,10,-5,10,5),z(104))
    };
    public static float blend(Clip clip,float elapsed){
        float in=Math.max(0,Math.min(1,elapsed/5));
        float out=clip.loop?1:Math.max(0,Math.min(1,(clip.duration-elapsed)/6));
        return in*in*(3-2*in)*out*out*(3-2*out);
    }
    /** Dependency-free smoke test, runnable through the JDK source launcher. */
    public static void main(String[] args){
        for(Clip clip:CLIPS){
            if(clip.frames[0].tick!=0||clip.frames[clip.frames.length-1].tick!=clip.duration)
                throw new AssertionError(clip.name);
            for(int i=1;i<clip.frames.length;i++)if(clip.frames[i-1].tick>=clip.frames[i].tick)
                throw new AssertionError("unordered frames");
            for(int cue:clip.cues)if(cue<0||cue>=clip.duration||!clip.cue(cue))throw new AssertionError("cue");
            for(float t=0;t<clip.duration*2;t+=.25f)
                for(float angle:clip.sample(t))if(!Float.isFinite(angle)||Math.abs(angle)>Math.PI)
                    throw new AssertionError("angle");
            if(clip.loop&&!Arrays.equals(clip.sample(0),clip.sample(clip.duration)))throw new AssertionError("loop");
            if(blend(clip,0)!=0||(!clip.loop&&blend(clip,clip.duration)!=0))throw new AssertionError("blend");
        }
        System.out.println(CLIPS.length+" original clips: channel, cue, loop and blend checks passed");
    }
}
