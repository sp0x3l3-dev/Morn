package app.morn.client;

// Rows run from shoulder to tip. The last two form a tapered, clipped edge.
// Positions use the same Y-up skin pixels and 0..64 UVs as the cape strips.
final class WingMesh {
    interface Sink {
        void vertex(float x,float y,float z,float nx,float ny,float nz,int rgb,float u,float v);
    }
    private static final float DEPTH=.65f;
    private static final float[] Y={0,1.5f,15,18,20};
    private static final float[] INNER={-4.9f,-4.9f,-4.9f,-3.2f,1.4f};
    private static final float[] OUTER={3.8f,5.6f,5.6f,5.6f,4.5f};
    private final int side;
    private final float sweep;

    WingMesh(int side,float roll){
        this.side=side;
        // Shift the folded panel behind the shoulder as it spreads in flight.
        sweep=5f*Math.max(0,Math.min(1,(Math.abs(roll)-.3f)/1.2f));
    }
    private float x(int row,int edge){
        return side*((side==edge?OUTER:INNER)[row]-sweep);
    }
    private void panel(Sink b,int rgb,float frame,int frames,float offset){
        for(int face=-1;face<=1;face+=2){
            float z=face*(DEPTH+offset);
            for(int j=1;j<Y.length;j++){
                float bottom=frame+64*Y[j]/(20*frames);
                float top=frame+64*Y[j-1]/(20*frames);
                b.vertex(x(j,face),-Y[j],z,0,0,face,rgb,0,bottom);
                b.vertex(x(j,-face),-Y[j],z,0,0,face,rgb,64,bottom);
                b.vertex(x(j-1,-face),-Y[j-1],z,0,0,face,rgb,64,top);
                b.vertex(x(j-1,face),-Y[j-1],z,0,0,face,rgb,0,top);
            }
        }
    }
    void print(Sink b,float frame,int frames,float offset){
        panel(b,-1,frame,frames,offset);
    }
    void shell(Sink b,int rgb,int rim){
        panel(b,rgb,0,1,0);
        int last=Y.length-1;
        edge(b,x(0,1),-Y[0],x(0,-1),-Y[0],rim);
        edge(b,x(last,-1),-Y[last],x(last,1),-Y[last],rim);
        for(int j=1;j<=last;j++){
            edge(b,x(j,1),-Y[j],x(j-1,1),-Y[j-1],rim);
            edge(b,x(j-1,-1),-Y[j-1],x(j,-1),-Y[j],rim);
        }
    }
    private static void edge(Sink b,float x,float y,float u,float v,int rgb){
        float len=(float)Math.hypot(u-x,v-y);
        float nx=(v-y)/len, ny=(x-u)/len;
        b.vertex(x,y,DEPTH,nx,ny,0,rgb,0,0);
        b.vertex(u,v,DEPTH,nx,ny,0,rgb,0,0);
        b.vertex(u,v,-DEPTH,nx,ny,0,rgb,0,0);
        b.vertex(x,y,-DEPTH,nx,ny,0,rgb,0,0);
    }
}
