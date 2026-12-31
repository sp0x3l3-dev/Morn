package app.morn.client;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.util.Arrays;
import java.util.Base64;

// Coordinates in skin pixels. The head pose has already inverted the Y axis.
// Reverse Z to face the player forward and retain the winding of the quads.
final class FireflyCat {
    private record Asset(int fps, Encoded[] parts) {}
    private record Encoded(boolean light, String data, String faces, String track) {}
    private record Vertex(float x,float y,float z,float nx,float ny,float nz,int rgb) {}
    private record Part(boolean light,Vertex[] vertices,int[] indices,short[] track) {}
    private static final int FPS;
    private static final Part[] PARTS;
    static {
        try(var r=Morn.resource("firefly-cat.json")){
            Asset asset=Morn.JSON.fromJson(r,Asset.class);
            FPS=asset.fps();
            PARTS=Arrays.stream(asset.parts()).map(FireflyCat::decode).toArray(Part[]::new);
        } catch(IOException e){throw new UncheckedIOException(e);}
    }
    private static ByteBuffer buffer(String data){
        return ByteBuffer.wrap(Base64.getDecoder().decode(data)).order(ByteOrder.LITTLE_ENDIAN);
    }
    private static Part decode(Encoded source){
        ByteBuffer data=buffer(source.data());
        Vertex[] vertices=new Vertex[data.remaining()/12];
        for(int i=0;i<vertices.length;i++){
            vertices[i]=new Vertex(data.getShort()/2048f,data.getShort()/2048f,data.getShort()/2048f,
                data.get()/127f,data.get()/127f,data.get()/127f,
                (data.get()&255)<<16 | (data.get()&255)<<8 | (data.get()&255));
        }
        var q=buffer(source.faces()).asShortBuffer();
        int[] indices=new int[q.remaining()];
        for(int i=0;i<indices.length;i++)indices[i]=Short.toUnsignedInt(q.get());
        var motion=buffer(source.track()).asShortBuffer();
        short[] track=new short[motion.remaining()];
        motion.get(track);
        return new Part(source.light(),vertices,indices,track);
    }
    static void draw(WingMesh.Sink fur,WingMesh.Sink glow,float seconds){
        float frame=Math.max(0,seconds)*FPS;
        int tick=(int)frame;
        float t=frame-tick;
        float[] m=new float[12];
        for(Part part:PARTS){
            short[] track=part.track();
            int a=(tick%(track.length/12))*12,b=(a+12)%track.length;
            for(int i=0;i<12;i++)m[i]=(track[a+i]+(track[b+i]-track[a+i])*t)/1000f;
            WingMesh.Sink sink=part.light()?glow:fur;
            for(int index:part.indices()){
                Vertex v=part.vertices()[index];
                float nx=m[0]*v.nx+m[1]*v.ny+m[2]*v.nz;
                float ny=m[4]*v.nx+m[5]*v.ny+m[6]*v.nz;
                float nz=m[8]*v.nx+m[9]*v.ny+m[10]*v.nz;
                float len=(float)Math.sqrt(nx*nx+ny*ny+nz*nz);
                if(len<.0001f)len=1;
                sink.vertex(m[0]*v.x+m[1]*v.y+m[2]*v.z+m[3],
                    m[4]*v.x+m[5]*v.y+m[6]*v.z+m[7]+8.45f,
                    -(m[8]*v.x+m[9]*v.y+m[10]*v.z+m[11]),
                    nx/len,ny/len,-nz/len,v.rgb,0,0);
            }
        }
    }
}
