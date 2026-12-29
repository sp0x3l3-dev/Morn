package app.morn.client;

// Sixteen one-pixel strips. Each spring follows the strip above it. The first
// vertex stays at the shoulders, and no segment ever stretches.
final class CapeMotion {
    static final int N=16;
    static final float LENGTH=16f/N;
    static final float DEPTH=.60f;
    private final float[] pitch=new float[N], speed=new float[N];
    private float last=Float.NaN;
    private int player=-1;
    record Mesh(float[] y,float[] z) {}
    Mesh sample(int id,float time,float lean,float flap){
        float dt=time-last;
        float target=Math.clamp(.13f+(lean+.55f*flap)*.01745f,.095f,1.18f);
        float motion=Math.clamp((Math.abs(lean)+.45f*Math.abs(flap))/34f,0f,1f);
        if(id!=player||!Float.isFinite(dt)||dt<0||dt>5){
            for(int i=0;i<N;i++)pitch[i]=Math.clamp(target-.22f*motion*i/(N-1f),.055f,1.25f);
            java.util.Arrays.fill(speed,0);
            player=id;
        }else if(dt>0){
            int steps=(int)Math.ceil(dt*8);
            float step=dt/steps;
            for(int n=1;n<=steps;n++){
                float t=last+n*step;
                for(int i=0;i<N;i++){
                    float u=i/(float)(N-1);
                    float wave=(.016f+(.045f+.17f*motion)*u)*(float)Math.sin(t*.24f-u*5.1f);
                    float curve=target-(.055f+.30f*motion)*u;
                    float desired=i==0?target:.42f*pitch[i-1]+.58f*curve+wave;
                    speed[i]+=step*((desired-pitch[i])*3.2f-speed[i]*2.3f);
                    pitch[i]=Math.clamp(pitch[i]+speed[i]*step,.055f,1.25f);
                }
            }
        }
        last=time;
        float[] y=new float[N+1],z=new float[N+1];
        z[0]=2.86f;
        for(int i=0;i<N;i++){
            y[i+1]=y[i]-LENGTH*(float)Math.cos(pitch[i]);
            z[i+1]=z[i]+LENGTH*(float)Math.sin(pitch[i]);
        }
        return new Mesh(y,z);
    }
}
