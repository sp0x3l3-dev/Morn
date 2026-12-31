package app.morn.client;

import java.io.*;
import java.nio.*;
import java.util.*;
import com.google.gson.*;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.blaze3d.vertex.VertexConsumer;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.resources.Identifier;

// Baked artist-authored CC0 glTF geometry; positions, smooth normals, surface colours.
final class LicensedModels {
    record Item(String key,float[] center,float[] scale,int tint,float blend,String motion,boolean flip) {}
    private static final Map<Integer,Item> items=new HashMap<>();
    private static final Map<String,byte[]> data=new HashMap<>();
    static {
        try(var reader=Morn.resource("licensed-items.json")){
            var json=JsonParser.parseReader(reader).getAsJsonObject();
            var gson=new Gson();
            for(var e:json.entrySet()){
                var i=gson.fromJson(e.getValue(),Item.class);
                items.put(Integer.parseInt(e.getKey()),i);
                if(!data.containsKey(i.key())){
                    try(var model=Morn.resource("licensed/"+i.key()+".json")){
                        byte[] bytes=Base64.getDecoder().decode(JsonParser.parseReader(model).getAsJsonObject().get("data").getAsString());
                        if(bytes.length%36!=0)throw new IOException("Malformed licensed mesh");
                        data.put(i.key(),bytes);
                    }
                }
            }
        }catch(Exception e){items.clear();data.clear();}
    }
    static Item item(Catalog.Item item){
        for(int i=0;i<Catalog.ITEMS.length;i++)if(Catalog.ITEMS[i]==item)return items.get(i);
        return null;
    }
    static Identifier thumb(int i){
        return items.containsKey(i)?Identifier.fromNamespaceAndPath("morn","textures/licensed_thumb_"+i+".png"):null;
    }
    private static int colour(ByteBuffer b,int offset,Item item,int tint){
        int r=b.get(offset)&255,g=b.get(offset+1)&255,bl=b.get(offset+2)&255;
        float l=.32f+.68f*(r+g+bl)/765f, f=item.blend();
        int rr=Math.round(r*(1-f)+((tint>>16)&255)*l*f);
        int gg=Math.round(g*(1-f)+((tint>>8)&255)*l*f);
        int bb=Math.round(bl*(1-f)+(tint&255)*l*f);
        return 0xff000000|(rr<<16)|(gg<<8)|bb;
    }
    private static void vertex(ByteBuffer b,int i,Item item,float[] center,float[] scale,int tint,
                               PoseStack.Pose pose,VertexConsumer v,int light,GoldfishMotion swim){
        float flip=item.flip()?-1:1;
        float x=b.getShort(i)/32760f*scale[0]*flip+center[0];
        float y=b.getShort(i+2)/32760f*scale[1]+center[1];
        float z=b.getShort(i+4)/32760f*scale[2]*flip+center[2];
        float nx=b.get(i+6)/scale[0]*flip,ny=b.get(i+7)/scale[1],nz=b.get(i+8)/scale[2]*flip;
        if(swim!=null){
            float dx=x-center[0], dy=y-center[1], dz=z-center[2];
            float w=GoldfishMotion.weight(dz);
            dx+=swim.sway(w);
            x=center[0]+swim.x()+swim.rotateX(dx,dy,dz);
            y=center[1]+swim.y()+swim.rotateY(dy,dz);
            z=center[2]+swim.z()+swim.rotateZ(dx,dy,dz);
            nz-=swim.slope(w)*nx;
            float rx=swim.rotateX(nx,ny,nz), ry=swim.rotateY(ny,nz);
            nz=swim.rotateZ(nx,ny,nz);
            nx=rx;ny=ry;
        }
        float length=(float)Math.sqrt(nx*nx+ny*ny+nz*nz);
        if(length<1e-5f){ny=1;length=1;}
        v.addVertex(pose,x,y,z).setColor(colour(b,i+9,item,tint)).setUv(.5f,.5f)
            .setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(pose,nx/length,ny/length,nz/length);
    }
    static void draw(Item item,PoseStack s,SubmitNodeCollector c,int light,float[] center,float[] scale,int tint,GoldfishMotion swim){
        byte[] raw=data.get(item.key());
        if(raw==null)return;
        c.submitCustomGeometry(s,RenderTypes.entityCutout(Attachments.WHITE),(pose,v)->{
            ByteBuffer b=ByteBuffer.wrap(raw);
            for(int i=0;i<raw.length;i+=36){
                // The game submits quads; repeat the last triangle corner.
                vertex(b,i,item,center,scale,tint,pose,v,light,swim);
                vertex(b,i+12,item,center,scale,tint,pose,v,light,swim);
                vertex(b,i+24,item,center,scale,tint,pose,v,light,swim);
                vertex(b,i+24,item,center,scale,tint,pose,v,light,swim);
            }
        });
    }
    static void render(Item m,Catalog.Item item,PoseStack s,SubmitNodeCollector c,int light,float t){
        if(m.motion().equals("orbit")){
            for(float[] a:item.boxes()){
                float angle=t*.075f,co=(float)Math.cos(angle),si=(float)Math.sin(angle);
                draw(m,s,c,0xf000f0,new float[]{a[0]*co-a[2]*si,a[1]+.6f*(float)Math.sin(t*.1f),a[0]*si+a[2]*co},
                     new float[]{a[3],a[4],a[5]},(int)a[6],null);
            }
        }else{
            float[] center=m.center().clone();
            if(m.motion().equals("bob"))center[1]+=.83f*(float)Math.sin(t*.09);
            boolean still=Morn.wallet!=null && Morn.wallet.instantMotion;
            GoldfishMotion swim="swim".equals(m.motion())?GoldfishMotion.sample(still?0:t/20f):null;
            draw(m,s,c,light,center,m.scale(),m.tint(),swim);
        }
    }
}
