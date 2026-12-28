package app.morn.client;

import java.util.Arrays;

/** Original Morn choreography. Angles are in degrees; time is in game ticks. */
public final class EmoteMotion {
    private EmoteMotion() {}
    public enum Effect { NONE, SPARK, CONFETTI, ORBIT, BEAT, SNOW, FIREFLY, RIBBON, HALO, GALAXY }
    public enum Prop { NONE, WAND, LANTERN, MARACA, BOOK, MUG, MIC, DRUM, BUBBLE, FLAG, CRYSTAL }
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
            f(84,8,0,12,0,-72,-29,-40,25,10,-5,10,5),z(104)),
        clip("Skyline shuffle",40,true,Effect.BEAT,Prop.NONE,new int[]{0,10,20,30},
            f(0,0,-10,-4,-8,-65,-30,24,20,-22,-9,16,6),
            f(10,-5,10,8,12,20,-40,-110,35,20,-7,-22,12),
            f(20,0,10,-4,8,24,-20,-65,30,16,-6,-22,9),
            f(30,-5,-10,8,-12,-110,-35,20,40,-22,-12,20,7),
            f(40,0,-10,-4,-8,-65,-30,24,20,-22,-9,16,6)),
        clip("Echo step",80,true,Effect.BEAT,Prop.NONE,new int[]{0,20,40,60},
            f(0,7,0,0,0,-25,-25,-25,25,-5,-3,-5,3),
            f(20,-5,-20,-5,-14,-115,-45,-25,50,-35,-7,18,8),
            f(40,5,8,8,10,-50,-14,-95,12,15,-5,-21,5),
            f(60,-5,20,0,16,-30,-48,-120,30,25,-7,-32,8),
            f(80,7,0,0,0,-25,-25,-25,25,-5,-3,-5,3)),
        clip("Neon groove",40,true,Effect.BEAT,Prop.NONE,new int[]{0,10,20,30},
            f(0,8,0,20,0,25,-18,25,18,25,-14,25,14),
            f(10,-12,-22,-5,-15,-145,-28,-35,60,-25,-12,10,11),
            f(20,8,0,20,0,25,-18,25,18,25,-14,25,14),
            f(30,-12,22,-5,15,-35,-60,-145,28,10,-11,-25,12),
            f(40,8,0,20,0,25,-18,25,18,25,-14,25,14)),
        clip("Tidal sway",80,true,Effect.RIBBON,Prop.NONE,new int[]{0,20,40,60},
            f(0,0,-15,5,-15,-40,-55,-70,10,-12,-8,12,8),
            f(20,-4,18,-3,10,-85,-14,-40,65,12,-7,-12,8),
            f(40,0,15,5,15,-70,-10,-40,55,12,-8,-12,8),
            f(60,-4,-18,-3,-10,-40,-65,-85,14,-12,-8,12,7),
            f(80,0,-15,5,-15,-40,-55,-70,10,-12,-8,12,8)),
        clip("Windmill jig",40,true,Effect.BEAT,Prop.NONE,new int[]{0,10,20,30},
            f(0,0,0,5,0,-5,-75,-160,5,-20,-8,20,8),
            f(10,-6,-25,-3,-12,-115,-48,-5,75,12,-9,-25,10),
            f(20,0,0,5,0,-160,-5,-5,75,20,-8,-20,8),
            f(30,-6,25,-3,12,-5,-75,-115,48,-25,-10,12,9),
            f(40,0,0,5,0,-5,-75,-160,5,-20,-8,20,8)),
        clip("Pixel pulse",40,true,Effect.HALO,Prop.NONE,new int[]{0,10,20,30},
            f(0,5,0,12,0,-90,-10,-90,10,10,-10,10,10),
            f(10,-8,-35,-5,-15,-90,-75,15,5,-30,-8,5,12),
            f(20,5,0,12,0,-90,-10,-90,10,10,-10,10,10),
            f(30,-8,35,-5,15,15,-5,-90,75,5,-12,-30,8),
            f(40,5,0,12,0,-90,-10,-90,10,10,-10,10,10)),
        clip("Pep talk",60,false,Effect.SPARK,Prop.NONE,new int[]{24,48},
            z(0),
            f(12,4,-15,10,-5,-70,-30,-35,20,8,-5,8,5),
            f(24,-8,17,-5,7,-125,-15,-100,24,-6,-6,-6,6),
            f(36,5,0,14,0,-50,-42,-50,42,12,-6,12,6),
            f(48,-3,0,0,0,-82,-12,-82,12,0,-5,0,5),
            z(60)),
        clip("Dramatic gasp",64,false,Effect.SPARK,Prop.NONE,new int[]{26,51},
            z(0),
            f(13,-20,0,-15,0,-100,-15,-100,15,-15,-8,-15,8),
            f(26,12,-10,20,-7,-140,-8,-140,8,15,-4,15,4),
            f(38,-8,18,-9,10,-65,-50,-80,35,-8,-6,-8,6),
            f(51,0,0,5,0,-35,-15,-35,15,3,-3,3,3),
            z(64)),
        clip("Slow clap",80,false,Effect.NONE,Prop.NONE,new int[]{23,46,69},
            z(0),
            f(11,3,0,3,0,-75,-40,-75,40,0,-5,0,5),
            f(23,0,0,0,0,-88,15,-88,-15,0,-5,0,5),
            f(34,3,0,3,0,-75,-40,-75,40,0,-5,0,5),
            f(46,0,0,0,0,-88,15,-88,-15,0,-5,0,5),
            f(57,3,0,3,0,-75,-40,-75,40,0,-5,0,5),
            f(69,0,0,0,0,-88,15,-88,-15,0,-5,0,5),
            z(80)),
        clip("Royal flourish",80,false,Effect.HALO,Prop.NONE,new int[]{32,64},
            z(0),
            f(16,-5,-18,-5,-12,-150,-30,10,40,-5,-5,10,5),
            f(32,10,15,35,8,-25,-40,-85,10,13,-7,7,6),
            f(48,23,0,55,0,-8,-30,-80,20,-4,-5,-4,5),
            f(64,-8,0,-4,0,-120,-36,-10,24,5,-4,0,4),
            z(80)),
        clip("Victory flex",64,false,Effect.CONFETTI,Prop.NONE,new int[]{26,51},
            z(0),
            f(13,-6,-18,-6,-10,-105,-75,-30,42,-5,-10,-3,10),
            f(26,-12,0,-10,0,-135,-60,-135,60,-7,-12,-7,12),
            f(38,-6,18,-6,10,-30,-42,-105,75,-3,-10,-5,10),
            f(51,0,0,0,0,-45,-30,-45,30,0,-5,0,5),
            z(64)),
        clip("High five",48,false,Effect.SPARK,Prop.NONE,new int[]{19,38},
            z(0),
            f(10,-4,-8,0,-8,-110,-35,-15,10,0,-5,0,5),
            f(19,-10,0,-5,0,-170,-8,-10,12,-9,-5,3,5),
            f(29,5,10,8,8,-110,22,-20,15,9,-5,-2,5),
            f(38,0,0,0,0,-55,-20,0,10,0,-3,0,3),
            z(48)),
        clip("Field sketch",100,false,Effect.NONE,Prop.BOOK,new int[]{33,67},
            z(0),
            f(17,18,-10,14,-5,-65,-28,-60,15,4,-4,4,4),
            f(33,30,10,20,4,-92,8,-85,15,6,-4,6,4),
            f(50,23,-14,18,-7,-65,-5,-80,12,4,-5,4,5),
            f(67,15,18,9,8,-105,-15,-60,28,-3,-5,-3,5),
            f(83,-5,0,0,0,-70,-20,-35,20,0,-4,0,4),
            z(100)),
        clip("Tea break",100,false,Effect.NONE,Prop.MUG,new int[]{33,67},
            z(0),
            f(17,4,-12,4,-6,-40,-20,-10,12,0,-4,0,4),
            f(33,10,0,-4,0,-126,4,-15,10,-4,-4,0,4),
            f(50,12,5,0,3,-125,4,-15,14,-4,-4,0,4),
            f(67,-4,18,1,7,-75,-30,-10,17,3,-4,0,4),
            f(83,0,0,0,0,-32,-15,0,10,0,-3,0,3),
            z(100)),
        clip("Star serenade",80,true,Effect.FIREFLY,Prop.MIC,new int[]{0,20,40,60},
            f(0,-5,-16,2,-6,-105,-6,-35,30,-10,-6,10,6),
            f(20,-8,18,-4,8,-110,2,-85,48,12,-7,-10,6),
            f(40,5,0,10,-2,-96,-12,-20,55,-4,-6,4,6),
            f(60,-8,-18,-4,-8,-110,-10,-85,25,-10,-6,12,7),
            f(80,-5,-16,2,-6,-105,-6,-35,30,-10,-6,10,6)),
        clip("Pocket percussion",40,true,Effect.BEAT,Prop.DRUM,new int[]{0,10,20,30},
            f(0,8,0,7,0,-55,-10,-105,15,10,-8,10,8),
            f(10,-4,-10,-3,-8,-55,-20,-55,-8,-18,-7,10,9),
            f(20,8,0,7,0,-55,-10,-105,15,10,-8,10,8),
            f(30,-4,10,-3,8,-55,0,-55,8,10,-9,-18,7),
            f(40,8,0,7,0,-55,-10,-105,15,10,-8,10,8)),
        clip("Bubble wand",100,false,Effect.FIREFLY,Prop.BUBBLE,new int[]{33,67},
            z(0),
            f(17,0,-16,4,-8,-62,-38,-15,10,3,-5,0,5),
            f(33,10,8,9,8,-117,3,-52,32,6,-5,6,5),
            f(50,-10,18,-7,12,-142,-20,-15,48,-10,-8,5,7),
            f(67,-6,-20,-3,-12,-95,-55,-40,20,5,-7,-10,6),
            f(83,0,0,0,0,-32,-20,-8,10,0,-3,0,3),
            z(100)),
        clip("Flag parade",80,true,Effect.RIBBON,Prop.FLAG,new int[]{0,20,40,60},
            f(0,0,-15,0,-5,-120,-25,-25,15,-22,-5,22,5),
            f(20,-4,0,-5,6,-145,-8,-45,30,22,-5,-22,5),
            f(40,4,15,5,5,-105,-45,-20,22,-22,-5,22,5),
            f(60,-4,0,-5,-6,-145,-8,-45,30,22,-5,-22,5),
            f(80,0,-15,0,-5,-120,-25,-25,15,-22,-5,22,5)),
        clip("Crystal bloom",104,false,Effect.GALAXY,Prop.CRYSTAL,new int[]{35,69},
            z(0),
            f(17,9,-15,14,-10,-50,-38,-40,32,10,-7,6,7),
            f(35,-20,15,-12,11,-145,-15,-100,38,-10,-10,-6,10),
            f(52,-12,-15,-5,-12,-135,32,-70,48,7,-6,-11,7),
            f(69,-24,10,-10,10,-160,-18,-125,30,-8,-9,-8,9),
            f(87,0,0,5,0,-55,-20,-55,20,4,-5,4,5),
            z(104)),
        clip("Snow swirl",96,false,Effect.SNOW,Prop.NONE,new int[]{38,77},
            z(0),
            f(19,-8,0,3,0,-90,-70,-90,70,0,-8,0,8),
            f(38,-18,22,-10,15,-130,-30,-60,55,-12,-8,10,7),
            f(58,-18,-22,-10,-15,-60,-55,-130,30,10,-7,-12,8),
            f(77,5,0,15,0,-40,-30,-40,30,9,-5,9,5),
            z(96)),
        clip("Firefly trail",100,false,Effect.FIREFLY,Prop.NONE,new int[]{40,80},
            z(0),
            f(20,-10,-18,5,-9,-85,-30,-25,25,0,-5,0,5),
            f(40,-20,18,-10,10,-45,-55,-120,25,-2,-6,3,6),
            f(60,-14,0,-5,0,-115,-38,-115,38,-5,-8,-5,8),
            f(80,4,0,8,0,-50,-20,-50,20,8,-4,8,4),
            z(100)),
        clip("Ribbon arc",88,false,Effect.RIBBON,Prop.NONE,new int[]{29,59},
            z(0),
            f(15,-4,-20,0,-12,-145,-18,-40,35,-6,-10,8,8),
            f(29,-10,18,-8,15,-65,-57,-135,25,12,-9,-12,8),
            f(44,-6,-18,4,-12,-130,-22,-55,60,-10,-10,12,8),
            f(59,-12,0,-8,0,-150,-35,-150,35,-8,-10,-8,10),
            f(73,3,0,8,0,-50,-30,-50,30,6,-5,6,5),
            z(88)),
        clip("Solar flare",104,false,Effect.HALO,Prop.NONE,new int[]{35,69},
            z(0),
            f(17,15,0,20,0,-35,-25,-35,25,18,-8,18,8),
            f(35,-24,0,-15,0,-165,-24,-165,24,-15,-12,-15,12),
            f(52,-8,25,-5,12,-115,-60,-50,50,6,-10,-12,8),
            f(69,-22,-15,-12,-8,-155,-22,-140,32,-10,-10,-10,10),
            f(87,3,0,6,0,-55,-20,-55,20,4,-5,4,5),
            z(104)),
        clip("Galaxy finale",120,false,Effect.GALAXY,Prop.CRYSTAL,new int[]{40,80},
            z(0),
            f(20,10,-22,15,-15,-65,-45,-45,35,12,-9,-12,8),
            f(40,-24,15,-15,12,-170,-18,-100,40,-16,-10,5,12),
            f(60,-12,-25,-6,-15,-100,50,-95,48,12,-10,-12,10),
            f(80,-24,20,-10,15,-160,-28,-150,28,-12,-11,-12,11),
            f(100,-10,0,-3,0,-125,-45,-125,45,-5,-8,-5,8),
            z(120))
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
