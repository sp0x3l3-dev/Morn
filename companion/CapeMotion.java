package app.morn.client;

// Sixteen fixed-length strips, with a closed lining offset along the cloth normal.
final class CapeMotion {
    static final int N=16;
    static final float WIDTH=10f, ANCHOR=2.72f;
    static final float LENGTH=16f/N;
    static final float DEPTH=.4f;
    // Match the launcher's 3.2 s glow. Wall time also works in the paused locker.
    static int moonAlpha(long nanos,boolean reduced){
        if(reduced)return 153;
        double phase=Math.floorMod(nanos,3_200_000_000L)/3_200_000_000.0;
        return 153-(int)Math.round(102*Math.cos(2*Math.PI*phase));
    }

    // World time controls visibility. Wall time controls just the 3.2 s pulse.
    static int moonAlpha(long dayTicks,long nanos,boolean reduced){
        long tick=Math.floorMod(dayTicks,24_000L);
        if(tick<=12_000)return 0;
        double t=Math.min(1,Math.min(tick-12_000,24_000-tick)/1000.0);
        return (int)Math.round(moonAlpha(nanos,reduced)*t*t*(3-2*t));
    }

    static float frame(float age,int count){
        return Math.floorMod((int)(age*.5f),count)*64f/count;
    }

    private final float[] pitch=new float[N], speed=new float[N];
    private float last=Float.NaN, movement;
    private int player=-1;
    record Surface(float[] y,float[] z) {}
    record Mesh(float[] y,float[] z,float[] normalY,float[] normalZ) {
        Surface surface(float offset) {
            float[] sy=new float[N+1],sz=new float[N+1];
            for(int i=0;i<=N;i++){
                sy[i]=y[i]+normalY[i]*offset;
                sz[i]=z[i]+normalZ[i]*offset;
            }
            return new Surface(sy,sz);
        }
    }
    private static float clamp(float value,float low,float high){
        return Math.max(low,Math.min(high,value));
    }
    // Match the Locker solver in capeMotion.ts. Keep wave phase independent of
    // speed: changing pace late in a session must never jump to another phase.
    private static float desired(float effort,float lean,float flap,float time,int i){
        float u=i/(N-1f);
        float base=clamp(.13f+.88f*effort+.003f*lean+.002f*flap,.10f,1.27f);
        float bend=(.045f+.48f*effort)*u;
        float wave=(.009f+.18f*effort)*u*(float)Math.sin(time*.36f-u*7.6f);
        float ripple=.03f*effort*u*(float)Math.sin(time*.60f-u*12.4f);
        return clamp(base-bend+wave+ripple,.04f,1.38f);
    }
    Mesh sample(int id,float time,float lean,float flap,float stride){
        float dt=time-last;
        float effort=clamp(stride,0f,1f);
        boolean reset=id!=player||!Float.isFinite(dt)||dt<0||dt>5;
        if(reset){
            movement=effort;
            for(int i=0;i<N;i++)pitch[i]=desired(effort,lean,flap,time,i);
            java.util.Arrays.fill(speed,0);
            player=id;
        }else if(dt>0){
            int steps=(int)Math.ceil(dt*8);
            float step=dt/steps;
            for(int n=1;n<=steps;n++){
                float t=last+n*step;
                movement+=(effort-movement)*(1-(float)Math.exp(-step*.43f));
                for(int i=0;i<N;i++){
                    // A softer spring at the hem follows the shoulders with a delay.
                    float frequency=2.1f-1.42f*i/(N-1f);
                    float wanted=desired(movement,lean,flap,t,i);
                    speed[i]+=step*frequency*((wanted-pitch[i])*frequency-1.7f*speed[i]);
                    pitch[i]=clamp(pitch[i]+speed[i]*step,.04f,1.38f);
                }
            }
        }
        last=time;
        float[] y=new float[N+1],z=new float[N+1],ny=new float[N+1],nz=new float[N+1];
        z[0]=ANCHOR;
        for(int i=0;i<N;i++){
            y[i+1]=y[i]-LENGTH*(float)Math.cos(pitch[i]);
            z[i+1]=z[i]+LENGTH*(float)Math.sin(pitch[i]);
        }
        for(int i=0;i<=N;i++){
            float angle=i==0?pitch[0]:i==N?pitch[N-1]:(pitch[i-1]+pitch[i])*.5f;
            ny[i]=(float)Math.sin(angle);
            nz[i]=(float)Math.cos(angle);
        }
        return new Mesh(y,z,ny,nz);
    }
}
