package app.morn.client;

import com.mojang.blaze3d.platform.NativeImage;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.math.Axis;
import com.mojang.blaze3d.vertex.VertexConsumer;
import java.io.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import net.fabricmc.loader.api.FabricLoader;
import net.minecraft.client.Minecraft;
import net.minecraft.client.model.player.PlayerModel;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.layers.RenderLayer;
import net.minecraft.client.renderer.entity.player.AvatarRenderer;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.client.renderer.rendertype.RenderTypes;
import net.minecraft.client.renderer.texture.OverlayTexture;
import net.minecraft.resources.Identifier;
import org.joml.Vector3f;

public final class Attachments extends RenderLayer<AvatarRenderState,PlayerModel> {
    record Look(int crest,int plume,int tint) {}
    record Quad(float tone,Vector3f[] points,Vector3f normal) {}
    record Shape(Vector3f root,Quad[] quads) {}
    static final Look NONE = new Look(0,0,0);
    static final Map<Identifier,Look> LOOKS = new ConcurrentHashMap<>();
    static final Identifier WHITE = Identifier.fromNamespaceAndPath("morn","textures/white.png");
    static final boolean EARS = FabricLoader.getInstance().isModLoaded("ears");
    static final Shape[] SHAPES = load();
    public Attachments(AvatarRenderer<?> renderer) { super(renderer); }

    public static void capture(Identifier key, NativeImage image) {
        LOOKS.remove(key);
        if (image.getWidth()!=64 || image.getHeight()!=64 || image.getPixel(60,0)!=0xff4d524e) return;
        int flags=image.getPixel(61,0);
        int crest=(flags>>8)&255, plume=flags&255;
        if (flags>>>16!=0xff01 || crest>3 || plume>2) return;
        if (LOOKS.size()>=512) LOOKS.clear();
        LOOKS.put(key,new Look(crest,plume,image.getPixel(62,0)&0xffffff));
    }

    private static Vector3f point(DataInputStream in) throws IOException {
        return new Vector3f(in.readShort()/1000f,in.readShort()/1000f,in.readShort()/1000f);
    }
    private static Shape[] load() {
        Shape[] shapes=new Shape[6];
        try (var in=new DataInputStream(new BufferedInputStream(Objects.requireNonNull(
            Attachments.class.getResourceAsStream("/assets/morn/forms.bin"))))) {
            for (int i=1;i<shapes.length;i++) {
                var root=point(in);
                var vertices=new Vector3f[in.readUnsignedShort()];
                for (int j=0;j<vertices.length;j++) vertices[j]=point(in);
                var faces=new Quad[in.readUnsignedShort()];
                for (int j=0;j<faces.length;j++) {
                    float tone=in.readByte()/127f;
                    var v=new Vector3f[4];
                    for (int k=0;k<4;k++) v[k]=vertices[in.readUnsignedShort()];
                    var normal=new Vector3f(v[1]).sub(v[0]).cross(new Vector3f(v[2]).sub(v[0]));
                    if (normal.lengthSquared()<1e-10f) normal.set(0,1,0);
                    else normal.normalize();
                    faces[j]=new Quad(tone,v,normal);
                }
                shapes[i]=new Shape(root,faces);
            }
        } catch (IOException e) { throw new UncheckedIOException(e); }
        return shapes;
    }
    public static boolean localCape(UUID id) {
        return Morn.wallet!=null && Catalog.cloak() && Minecraft.getInstance().getUser().getProfileId().equals(id);
    }
    static int shade(int rgb,float tone) {
        int target=tone>0 ? 0xfffaf8 : 0x09081b;
        float f=Math.abs(tone);
        int colour=0xff000000;
        for (int n=0;n<=16;n+=8)
            colour|=Math.round(((rgb>>n)&255)*(1-f)+((target>>n)&255)*f)<<n;
        return colour;
    }

    @Override public void submit(PoseStack stack,SubmitNodeCollector collector,int light,
                                  AvatarRenderState state,float yaw,float pitch) {
        if (state.isInvisible || state.isSpectator || state.skin==null) return;
        var look=LOOKS.getOrDefault(state.skin.body().texturePath(),NONE);
        var player=Minecraft.getInstance().player;
        var wallet=Morn.wallet;
        boolean local=player!=null && state.id==player.getId() && wallet!=null;
        var frame=Catalog.motion(state);
        if(frame!=null)Locker.limbs(stack,collector,light,state,getParentModel(),frame);
        if(local)Locker.submit(stack,collector,light,state,getParentModel(),Catalog.visible(),frame);
        if(!local && frame!=null)Locker.instrument(stack,collector,light,state,getParentModel(),frame);
        // Respect legacy skin attachments without recolouring the equipped items.
        int crest=EARS && look.crest!=3?0:look.crest;
        int plume=EARS || local && Catalog.visible().has(32)?0:look.plume;
        if(crest!=0)draw(stack,collector,light,crest,look.tint,0);
        if(plume!=0 && !state.isFallFlying)draw(stack,collector,light,3+plume,look.tint,.34f+.14f*(float)Math.sin(.11*state.ageInTicks));
    }
    public static void rig(PlayerModel model,AvatarRenderState state){
        var frame=Catalog.motion(state);
        boolean active=frame!=null;
        model.rightArm.skipDraw=model.leftArm.skipDraw=model.rightLeg.skipDraw=model.leftLeg.skipDraw=active;
        model.rightSleeve.skipDraw=model.leftSleeve.skipDraw=model.rightPants.skipDraw=model.leftPants.skipDraw=active;
        if(active){
            var a=frame.values();
            float r=(float)Math.PI/180;
            model.rightArm.setRotation(a[1]*r,0,a[2]*r);
            model.leftArm.setRotation(a[3]*r,0,a[4]*r);
            model.rightLeg.setRotation(a[7]*r,0,0);
            model.leftLeg.setRotation(a[8]*r,0,0);
            model.head.setRotation(a[5]*r,a[6]*r,0);
            model.body.yRot=a[13]*r;
            double left=Math.cos(a[8]*r)+Math.cos((a[8]+a[12])*r);
            double right=Math.cos(a[7]*r)+Math.cos((a[7]+a[11])*r);
            float drop=(float)Math.max(0,10-6*Math.max(left,right));
            model.body.y+=drop; model.head.y+=drop;
            model.rightArm.y+=drop; model.leftArm.y+=drop;
            model.rightLeg.y+=drop; model.leftLeg.y+=drop;
        }
    }
    private void draw(PoseStack stack,SubmitNodeCollector collector,int light,int id,int tint,float flap) {
        var shape=SHAPES[id];
        var root=shape.root;
        for (int side=(id==2?1:-1);side<=1;side+=2) {
            stack.pushPose();
            (id>3?getParentModel().body:getParentModel().head).translateAndRotate(stack);
            stack.translate(side*root.x/16,-root.y/16,root.z/16);
            if (id>3) stack.rotate(Axis.YP,-side*flap);
            stack.scale(side/16f,-1/16f,1/16f);
            collector.submitCustomGeometry(stack,RenderTypes.entityCutout(WHITE),(pose,vertices)->{
                for (var quad:shape.quads) {
                    int colour=shade(tint,quad.tone);
                    var n=quad.normal;
                    for (var v:quad.points)
                        vertices.addVertex(pose,v.x,v.y,v.z).setColor(colour).setUv(.5f,.5f)
                            .setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(pose,n.x,n.y,n.z);
                }
            });
            stack.popPose();
        }
    }
}

// All dimensions are skin pixels in the parent bone's space. Positive Y is up,
// positive Z is behind the player. A single submission shares light and material.
final class Locker {
    private record Blocks(PoseStack.Pose pose,VertexConsumer vertices,int light) {
        void vertex(float x,float y,float z,float nx,float ny,float nz,int rgb,float u,float v) {
            vertices.addVertex(pose,x,y,z).setColor(0xff000000|rgb).setUv(u/64,v/64)
                .setOverlay(OverlayTexture.NO_OVERLAY).setLight(light).setNormal(pose,nx,ny,nz);
        }
        void face(float x,float y,float z,float dx,float dy,float dz,float ax,float ay,float az,
                  float nx,float ny,float nz,int colour,float u,float v,float width,float height) {
            vertex(x,y,z,nx,ny,nz,colour,u,v+height);
            vertex(x+dx,y+dy,z+dz,nx,ny,nz,colour,u+width,v+height);
            vertex(x+dx+ax,y+dy+ay,z+dz+az,nx,ny,nz,colour,u+width,v);
            vertex(x+ax,y+ay,z+az,nx,ny,nz,colour,u,v);
        }
        void box(float x,float y,float z,float w,float h,float d,int rgb) {
            cube(x,y,z,w,h,d,rgb,0,0,0,0,0);
        }
        void cube(float x,float y,float z,float w,float h,float d,int rgb,int u,int v,int a,int b,int c) {
            int side=a==0?Attachments.shade(rgb,-.18f):rgb;
            int dark=a==0?Attachments.shade(rgb,-.36f):rgb;
            int top=a==0?Attachments.shade(rgb,.21f):rgb;
            face(x,y,z,w,0,0,0,h,0,0,0,-1,rgb,u+c,v+c,a,b);
            face(x+w,y,z+d,-w,0,0,0,h,0,0,0,1,rgb,u+2*c+a,v+c,a,b);
            face(x,y,z+d,0,0,-d,0,h,0,-1,0,0,side,u,v+c,c,b);
            face(x+w,y,z,0,0,d,0,h,0,1,0,0,side,u+c+a,v+c,c,b);
            face(x,y+h,z,w,0,0,0,0,d,0,1,0,top,u+c,v,a,c);
            face(x,y,z+d,w,0,0,0,0,-d,0,-1,0,dark,u+c+a,v,a,c);
        }
        void half(float x,float y,float w,float inflate,int u,int v,int offset) {
            float left=x-w/2-inflate, bottom=y-6-inflate, front=-2-inflate;
            float width=w+2*inflate, deep=4+2*inflate, height=6+2*inflate;
            int row=v+4+offset;
            face(left,bottom,front,width,0,0,0,height,0,0,0,-1,-1,u+4,row,w,6);
            face(left+width,bottom,-front,-width,0,0,0,height,0,0,0,1,-1,u+8+w,row,w,6);
            face(left,bottom,-front,0,0,-deep,0,height,0,-1,0,0,-1,u,row,4,6);
            face(left+width,bottom,front,0,0,deep,0,height,0,1,0,0,-1,u+4+w,row,4,6);
            face(left,bottom+height,front,width,0,0,0,0,deep,0,1,0,-1,u+4,v,w,4);
            face(left,bottom,-front,width,0,0,0,0,-deep,0,-1,0,-1,u+4+w,v,w,4);
        }
    }
    static void limbs(PoseStack s,SubmitNodeCollector c,int light,AvatarRenderState st,PlayerModel p,Catalog.Frame frame) {
        boolean slim=st.skin.model()==net.minecraft.world.entity.player.PlayerModelType.SLIM;
        var tex=RenderTypes.entityCutout(st.skin.body().texturePath());
        var parts=new net.minecraft.client.model.geom.ModelPart[]{p.rightArm,p.leftArm,p.rightLeg,p.leftLeg};
        boolean[] outer={st.showRightSleeve,st.showLeftSleeve,st.showRightPants,st.showLeftPants};
        int[][] uv={{40,16,40,32},{32,48,48,48},{0,16,0,32},{16,48,0,48}};
        for(int i=0;i<4;i++){
            int j=i;
            boolean arm=j<2;
            float width=arm&&slim?3:4;
            float center=arm?(j==0?-1:1)*(slim?.5f:1):0;
            float top=arm?2:0;
            s.pushPose();
            parts[i].translateAndRotate(s);
            s.scale(1/16f,-1/16f,1/16f);
            for(int k=0;k<2;k++){
                int half=k;
                if(k==1) {
                    s.translate(0,top-6,0);
                    s.rotateDegrees(Axis.XP,-frame.values()[9+j]);
                }
                c.submitCustomGeometry(s,tex,(pose,v)->{
                    Blocks b=new Blocks(pose,v,light);
                    float y=half==0?top:0;
                    b.half(center,y,width,.015f,uv[j][0],uv[j][1],half*6);
                    if(outer[j]) b.half(center,y,width,.25f,uv[j][2],uv[j][3],half*6);
                });
            }
            if(arm && Catalog.ALL[frame.n()].prop().equals("drums")){
                s.translate(center,-5.35f,0);
                s.rotateDegrees(Axis.XP,8.6f);
                c.submitCustomGeometry(s,RenderTypes.entityCutout(Attachments.WHITE),
                    (pose,v)->new Blocks(pose,v,light).box(-.17f,-4,-.16f,.34f,5,.32f,0xeab778));
            }
            s.popPose();
        }
    }

    static void instrument(PoseStack s,SubmitNodeCollector c,int light,AvatarRenderState state,PlayerModel model,Catalog.Frame frame){
        String prop=Catalog.ALL[frame.n()].prop();
        if(!prop.isEmpty()) item(s,c,light,state,model,Catalog.ITEMS[Catalog.WEAR+(prop.equals("keys")?1:0)],frame);
    }
    static void submit(PoseStack s,SubmitNodeCollector c,int light,AvatarRenderState state,PlayerModel model,
                       Catalog.Fit fit,Catalog.Frame frame){
        for(int i:fit.gear())item(s,c,light,state,model,Catalog.ITEMS[i],frame);
        if(frame!=null)instrument(s,c,light,state,model,frame);
    }
    private static final CapeMotion capeMotion=new CapeMotion();
    private static void cape(PoseStack s, SubmitNodeCollector c,int light,AvatarRenderState state,float[] a){
        var mesh=capeMotion.sample(state.id,state.ageInTicks,state.capeLean,state.capeFlap);
        float[] y=mesh.y(),z=mesh.z();
        float depth=CapeMotion.DEPTH,half=depth/2;
        int rgb=(int)a[6],id=(int)a[8],count=id<5?1:16;
        float frame=Math.floorMod((int)(state.ageInTicks*.5f),count)*64f/count;
        // Adjacent quads share both edges. Draw the lining, hem and edges
        // together and keep the outer print on a single continuous UV sheet.
        c.submitCustomGeometry(s,RenderTypes.entityCutout(Attachments.WHITE),(pose,v)->{
            Blocks b=new Blocks(pose,v,light);
            int end=CapeMotion.N,side=Attachments.shade(rgb,.09f);
            b.face(-5,0,z[0]-half,10,0,0,0,0,depth,0,1,0,side,0,0,1,1);
            b.face(-5,y[end],z[end]+half,10,0,0,0,0,-depth,0,-1,0,rgb,0,0,1,1);
            for(int j=1;j<=end;j++){
                float dy=y[j-1]-y[j],dz=z[j-1]-z[j];
                b.face(-5,y[j],z[j]-half,10,0,0,0,dy,dz,0,dz/2,-dy/2,rgb,0,0,1,1);
                b.face(-5,y[j],z[j]+half,0,0,-depth,0,dy,dz,-1,0,0,side,0,0,1,1);
                b.face(5,y[j],z[j]-half,0,0,depth,0,dy,dz,1,0,0,side,0,0,1,1);
            }
        });
        printCape(s,c,light,id,half,y,z,frame,count);
        if(id==16)printCape(s,c,0xf000f0,17,half+.012f,y,z,frame,count);
    }
    private static void printCape(PoseStack s,SubmitNodeCollector c,int light,int id,float half,
                                  float[] y,float[] z,float frame,int count){
        var layer=id==17?RenderTypes.entityTranslucentEmissive(Catalog.PRINTS[id]):RenderTypes.entityCutout(Catalog.PRINTS[id]);
        c.submitCustomGeometry(s,layer,(pose,v)->{
            Blocks b=new Blocks(pose,v,light);
            float strip=64f/(count*CapeMotion.N);
            for(int j=1;j<=CapeMotion.N;j++){
                float dy=y[j-1]-y[j],dz=z[j-1]-z[j];
                b.face(5,y[j],z[j]+half,-10,0,0,0,dy,dz,0,-dz/2,dy/2,-1,0,frame+(j-1)*strip,64,strip);
            }
        });
    }
    static void item(PoseStack s,SubmitNodeCollector c,int light,AvatarRenderState state,PlayerModel model,
                     Catalog.Item item,Catalog.Frame frame){
        if(state.isFallFlying && (item.slot().equals("wings") || item.slot().equals("back")))return;
        s.pushPose();
        (item.bone().equals("head")?model.head:model.body).translateAndRotate(s);
        s.scale(.0625f,-.0625f,.0625f);
        float t=state.ageInTicks;
        if(item.slot().equals("wings")){
            for(int side:new int[]{-1,1}){
                s.pushPose();
                s.translate(side*2.45f,-2,2.74f);
                s.rotate(Axis.YP,-side*(.28f+.22f*(float)Math.sin(.11*t)));
                s.translate(-side*2.45f,2,-2.74f);
                c.submitCustomGeometry(s,RenderTypes.entityCutout(Attachments.WHITE),(pose,v)->{
                    var b=new Blocks(pose,v,light);
                    for(float[] a:item.boxes()) if(a[7]==2*side)
                        b.box(a[0]-a[3]/2,a[1]-a[4]/2,a[2]-a[5]/2,a[3],a[4],a[5],(int)a[6]);
                });
                s.popPose();
            }
            s.popPose();return;
        }
        if(item.group().equals("Cloaks")){
            cape(s,c,light,state,item.boxes()[0]);
            s.popPose();return;
        }
        c.submitCustomGeometry(s,RenderTypes.entityCutout(Attachments.WHITE),(pose,v)->{
            Blocks b=new Blocks(pose,v,light);
            for(float[] a:item.boxes()){
                float y=a[1], h=a[4];
                int n=(int)a[7];
                if(n==3)h*=1.1f+.57f*(float)Math.sin(t*1.3+a[0]);
                if(n==4||n==5)y+=.83f*(float)Math.sin(t*.09)+(n==5?.57f*(float)Math.sin(t*.41):0);
                if(n>=6 && frame!=null)y-=.35f*frame.values()[n+8];
                b.box(a[0]-a[3]/2,y-h/2,a[2]-a[5]/2,a[3],h,a[5],(int)a[6]);
            }
        });
        for(float[] a:item.boxes())if(a[8]>=0){
            int id=(int)a[8],count=id<5?1:16;
            float row=(int)(t*.5f)%count;
            float dir=a[2]>0?1:-1;
            c.submitCustomGeometry(s,RenderTypes.entityCutout(Catalog.PRINTS[id]),(pose,v)->{
                Blocks b=new Blocks(pose,v,light);
                b.face(a[0]+dir*a[3]/2,a[1]-a[4]/2,a[2]+dir*(a[5]/2+.021f),-dir*a[3],0,0,0,a[4],0,
                    0,0,dir,-1,0,row*64/count,64,64f/count);
            });
        }
        s.popPose();
    }
}
