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
        if(local)Locker.emote(stack,collector,light,state,getParentModel());
        if(local && wallet.hideCosmetics && Catalog.selection<0)return;
        if(local)Locker.submit(stack,collector,light,state,getParentModel(),Catalog.visible());
        // Respect legacy skin attachments without recolouring the equipped items.
        int crest=EARS && look.crest!=3?0:look.crest;
        int plume=EARS || local && (Catalog.visible().has(32)||Catalog.visible().has(41))?0:look.plume;
        if(crest!=0)draw(stack,collector,light,crest,look.tint,0);
        if(plume!=0 && !state.isFallFlying)draw(stack,collector,light,3+plume,look.tint,.34f+.14f*(float)Math.sin(.11*state.ageInTicks));
    }
    private void draw(PoseStack stack,SubmitNodeCollector collector,int light,int id,int tint,float flap) {
        var shape=SHAPES[id];
        var root=shape.root;
        for (int side=(id==2?1:-1);side<=1;side+=2) {
            stack.pushPose();
            (id>3?getParentModel().body:getParentModel().head).translateAndRotate(stack);
            stack.translate(side*root.x/16,-root.y/16,root.z/16);
            if (id>3) stack.mulPose(Axis.YP.rotation(-side*flap));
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
        void sculpt(Catalog.Item item,float[] a,float x,float y,float z,float h){
            float w=a[3],d=a[5];int rgb=(int)a[6];
            for(var v:CosmeticGeometry.mesh(CosmeticGeometry.kind(item,a))){
                float nx=v.nx()/w,ny=v.ny()/h,nz=v.nz()/d;
                float n=(float)Math.sqrt(nx*nx+ny*ny+nz*nz);
                if(n<1e-6f){ny=1;n=1;}
                nx/=n;ny/=n;nz/=n;
                float tone=.06f*Math.max(0,-nz)-.09f*Math.max(0,-ny);
                vertex(x+v.x()*w/2,y+v.y()*h/2,z+v.z()*d/2,nx,ny,nz,
                    Attachments.shade(rgb,tone),0,0);
            }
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
    }
    static void emote(PoseStack s,SubmitNodeCollector c,int light,AvatarRenderState state,PlayerModel model){
        var clip=Emotes.active(state);
        if(clip==null)return;
        float t=Emotes.time(state),weight=EmoteMotion.blend(clip,t);
        if(weight<.02f)return;
        if(clip.prop()!=EmoteMotion.Prop.NONE){
            s.pushPose();
            model.rightArm.translateAndRotate(s);
            s.scale(.0625f,-.0625f,.0625f);
            s.translate(0,-10,-2);
            s.scale(weight,weight,weight);
            c.submitCustomGeometry(s,RenderTypes.entityCutout(Attachments.WHITE),(pose,v)->{
                var b=new Blocks(pose,v,light);
                switch(clip.prop()){
                    case WAND -> {
                        b.box(-.45f,-1,-.45f,.9f,9,.9f,0x70459b);
                        b.box(-1.7f,7,-1.7f,3.4f,1.2f,3.4f,0xffb8ea);
                        b.box(-.6f,5.9f,-.6f,1.2f,3.4f,1.2f,0xe5e6ff);
                    }
                    case LANTERN -> {
                        b.box(-1.7f,-3,-1.7f,3.4f,4,3.4f,0x544162);
                        b.box(-1.25f,-2.65f,-1.8f,2.5f,3.1f,.2f,0xffcf85);
                        b.box(-1.8f,-2.65f,-1.25f,.2f,3.1f,2.5f,0xffe6a0);
                        b.box(-.35f,1,-.35f,.7f,2,.7f,0xb8a7ca);
                    }
                    case MARACA -> {
                        b.box(-.45f,-2,-.45f,.9f,6,.9f,0x8b532d);
                        b.box(-1.8f,3,-1.8f,3.6f,4,3.6f,0xff855e);
                        b.box(-1.9f,4.5f,-1.9f,3.8f,1,3.8f,0xffe29d);
                    }
                    case BOOK -> {
                        b.box(-2.6f,-.4f,-1.5f,5.2f,.65f,3.5f,0x614267);
                        b.box(-2.3f,.26f,-1.35f,4.6f,.65f,3.2f,0xf3e0b4);
                        b.box(-.15f,.85f,-1.35f,.3f,.18f,3.2f,0xb6a283);
                        for(int j=0;j<3;j++)b.box(-2.0f,.94f,-.9f+j*.7f,1.55f,.08f,.13f,0x9e8e78);
                    }
                    case MUG -> {
                        b.box(-1.4f,-1.2f,-1.4f,2.8f,3.1f,2.8f,0x55bcae);
                        b.box(-1.08f,1.92f,-1.08f,2.16f,.14f,2.16f,0x92623f);
                        b.box(1.4f,-.5f,-.35f,.8f,1.9f,.7f,0x377973);
                        b.box(1.8f,-.1f,-.3f,.62f,1.1f,.6f,0x244c4b);
                    }
                    case MIC -> {
                        b.box(-.42f,-2,-.42f,.84f,5,.84f,0x363344);
                        b.box(-1.05f,3,-1.05f,2.1f,2.1f,2.1f,0xbab8db);
                        b.box(-1.15f,3.65f,-1.15f,2.3f,.35f,2.3f,0xe9b2e7);
                    }
                    case DRUM -> {
                        b.box(-2.3f,-1.8f,-2.3f,4.6f,3.3f,4.6f,0x9b5262);
                        b.box(-2.55f,1.5f,-2.55f,5.1f,.52f,5.1f,0xffe6b0);
                        b.box(-2.5f,-2.1f,-2.5f,5,.4f,5,0xdeb16f);
                        for(int side:new int[]{-1,1})b.box(side*2.1f-.25f,-1.8f,2.32f,.5f,3.4f,.18f,0xffce71);
                    }
                    case BUBBLE -> {
                        b.box(-.34f,-2,-.34f,.68f,5,.68f,0x66c2df);
                        b.box(-1.8f,3,-.35f,.48f,3.2f,.7f,0xde8bdb);
                        b.box(1.32f,3,-.35f,.48f,3.2f,.7f,0xde8bdb);
                        b.box(-1.8f,3,-.35f,3.6f,.48f,.7f,0x9de3ff);
                        b.box(-1.8f,5.72f,-.35f,3.6f,.48f,.7f,0x9de3ff);
                    }
                    case FLAG -> {
                        b.box(-.28f,-2,-.28f,.56f,10,.56f,0xbfa56b);
                        for(int j=0;j<5;j++){
                            float wave=(float)Math.sin(t*.22+j*.7)*.45f;
                            b.box(.3f+j,3.6f,wave,1.12f,4.3f,.35f,j%2==0?0x6677b8:0x80d9c7);
                            b.box(.3f+j,3.6f,wave-.05f,1.12f,.42f,.42f,0xe6e2ff);
                        }
                    }
                    case CRYSTAL -> {
                        b.box(-.45f,-1,-.45f,.9f,3.2f,.9f,0x4c4c86);
                        for(int j=0;j<5;j++){
                            float size=2.7f-.42f*j;
                            b.box(-size/2,2.2f+j*.8f,-size/2,size,.85f,size,j%2==0?0x84f5e2:0xbaaaff);
                        }
                        b.box(-.25f,6.5f,-.25f,.5f,.6f,.5f,0xe6ffff);
                    }
                    default -> {}
                }
            });
            s.popPose();
        }
        if(clip.effect()==EmoteMotion.Effect.NONE)return;
        s.pushPose();
        model.body.translateAndRotate(s);
        s.scale(.0625f,-.0625f,.0625f);
        c.submitCustomGeometry(s,RenderTypes.entityCutout(Attachments.WHITE),(pose,v)->{
            var b=new Blocks(pose,v,0xf000f0);
            int count=switch(clip.effect()){
                case CONFETTI, GALAXY -> 24;
                case RIBBON, HALO, SNOW -> 20;
                default -> 12;
            };
            int[] colors=switch(clip.effect()){
                case SNOW -> new int[]{0xe9ffff,0x9ddcff,0xdceaff,0xffffff};
                case FIREFLY -> new int[]{0xffe39a,0xa5e3a0,0xfff7c2,0xd0d87a};
                case RIBBON -> new int[]{0x79e4d9,0x99a6ff,0xffa4cb,0xcaf4fc};
                case HALO -> new int[]{0xffce63,0xfff4b0,0xff8b56,0xffffff};
                case GALAXY -> new int[]{0x9781ff,0x72dff5,0xf77edb,0xe5d9ff};
                default -> new int[]{0xff83bd,0xa595ff,0x80f6dc,0xffd071};
            };
            for(int i=0;i<count;i++){
                double phase=(t*.05+i/(double)count)%1;
                double angle=2*Math.PI*i/count+t*.045;
                float radius=10+(float)(phase*7);
                float y=(float)(6+phase*15);
                if(clip.effect()==EmoteMotion.Effect.CONFETTI)y=20-(float)(phase*27);
                if(clip.effect()==EmoteMotion.Effect.BEAT){radius=9+(float)(phase*13);y=-13+(float)(phase*4);}
                if(clip.effect()==EmoteMotion.Effect.SPARK){radius=8+(float)(phase*5);y=8+(float)(phase*11);}
                if(clip.effect()==EmoteMotion.Effect.SNOW){radius=7+(i%5)*2; y=25-(float)(phase*34);angle+=Math.sin(t*.06+i)*.25;}
                if(clip.effect()==EmoteMotion.Effect.FIREFLY){radius=9+(float)Math.sin(t*.07+i)*3;y=5+(float)Math.sin(t*.05+i*1.4)*9;angle+=Math.sin(t*.03+i)*.4;}
                if(clip.effect()==EmoteMotion.Effect.RIBBON){radius=10+(float)Math.sin(angle*2+t*.07)*3;y=8+(float)Math.sin(angle*2+t*.06)*9;}
                if(clip.effect()==EmoteMotion.Effect.HALO){radius=5+(float)(phase*16);y=-10+(float)(phase*28);}
                if(clip.effect()==EmoteMotion.Effect.GALAXY){radius=7+(i%3)*4;y=7+(float)Math.sin(angle*2+i%3)*8;angle+=i%3*.7;}
                float size=(float)(Math.sin(Math.PI*phase)*.9+.15)*weight;
                float px=(float)Math.cos(angle)*radius,pz=(float)Math.sin(angle)*radius;
                b.box(px-size/2,y-size/2,pz-size/2,size,size,size,colors[i%colors.length]);
            }
        });
        s.popPose();
    }
    static void submit(PoseStack s,SubmitNodeCollector c,int light,AvatarRenderState state,PlayerModel model,
                       Catalog.Fit fit){
        for(int i:fit.gear())item(s,c,light,state,model,Catalog.ITEMS[i]);
    }
    private static final CapeMotion capeMotion=new CapeMotion();
    private static void cape(PoseStack s, SubmitNodeCollector c,int light,AvatarRenderState state,float[] a){
        var player=Minecraft.getInstance().player;
        float stride=0;
        if(player!=null){
            double velocity=player.getDeltaMovement().horizontalDistance();
            stride=(float)Math.min(1,velocity/.15);
            if(player.isSprinting()&&velocity>.025)stride=Math.max(stride,.85f);
        }
        var mesh=capeMotion.sample(state.id,state.ageInTicks,state.capeLean,state.capeFlap,stride);
        float half=CapeMotion.DEPTH/2;
        var front=mesh.surface(-half);
        var back=mesh.surface(half);
        int rgb=(int)a[6],id=(int)a[8],count=id<5?1:16;
        float frame=Math.floorMod((int)(state.ageInTicks*.5f),count)*64f/count;
        // Offset along each row's normal: the thickness doesn't collapse when running.
        c.submitCustomGeometry(s,RenderTypes.entityCutout(Attachments.WHITE),(pose,v)->{
            Blocks b=new Blocks(pose,v,light);
            int end=CapeMotion.N,side=Attachments.shade(rgb,-.16f);
            float[] fy=front.y(),fz=front.z(),by=back.y(),bz=back.z();
            b.face(-5,fy[0],fz[0],10,0,0,0,by[0]-fy[0],bz[0]-fz[0],0,mesh.normalZ()[0],-mesh.normalY()[0],side,0,0,1,1);
            b.face(-5,by[end],bz[end],10,0,0,0,fy[end]-by[end],fz[end]-bz[end],0,-mesh.normalZ()[end],mesh.normalY()[end],side,0,0,1,1);
            for(int j=1;j<=end;j++){
                float ny=(mesh.y()[j-1]-mesh.y()[j])/CapeMotion.LENGTH;
                float nz=(mesh.z()[j]-mesh.z()[j-1])/CapeMotion.LENGTH;
                b.face(-5,fy[j],fz[j],10,0,0,0,fy[j-1]-fy[j],fz[j-1]-fz[j],0,-nz,-ny,rgb,0,0,1,1);
                b.vertex(-5,by[j],bz[j],-1,0,0,side,0,1);
                b.vertex(-5,fy[j],fz[j],-1,0,0,side,1,1);
                b.vertex(-5,fy[j-1],fz[j-1],-1,0,0,side,1,0);
                b.vertex(-5,by[j-1],bz[j-1],-1,0,0,side,0,0);
                b.vertex(5,fy[j],fz[j],1,0,0,side,0,1);
                b.vertex(5,by[j],bz[j],1,0,0,side,1,1);
                b.vertex(5,by[j-1],bz[j-1],1,0,0,side,1,0);
                b.vertex(5,fy[j-1],fz[j-1],1,0,0,side,0,0);
            }
        });
        if(id>=0)printCape(s,c,light,id,mesh,half+.006f,frame,count);
        else c.submitCustomGeometry(s,RenderTypes.entityCutout(Attachments.WHITE),(pose,v)->{
            Blocks b=new Blocks(pose,v,light);
            for(int j=1;j<=CapeMotion.N;j++){
                float ny=(mesh.y()[j-1]-mesh.y()[j])/CapeMotion.LENGTH;
                float nz=(mesh.z()[j]-mesh.z()[j-1])/CapeMotion.LENGTH;
                b.face(5,back.y()[j],back.z()[j],-10,0,0,0,back.y()[j-1]-back.y()[j],back.z()[j-1]-back.z()[j],0,nz,ny,rgb,0,0,1,1);
            }
        });
        if(id==16)printCape(s,c,0xf000f0,17,mesh,half+.018f,frame,count);
    }
    private static void printCape(PoseStack s,SubmitNodeCollector c,int light,int id,CapeMotion.Mesh mesh,float offset,
                                  float frame,int count){
        var layer=id==17?RenderTypes.entityTranslucentEmissive(Catalog.PRINTS[id]):RenderTypes.entityCutout(Catalog.PRINTS[id]);
        var back=mesh.surface(offset);
        c.submitCustomGeometry(s,layer,(pose,v)->{
            Blocks b=new Blocks(pose,v,light);
            float strip=64f/(count*CapeMotion.N);
            for(int j=1;j<=CapeMotion.N;j++){
                float ny=(mesh.y()[j-1]-mesh.y()[j])/CapeMotion.LENGTH;
                float nz=(mesh.z()[j]-mesh.z()[j-1])/CapeMotion.LENGTH;
                b.face(5,back.y()[j],back.z()[j],-10,0,0,0,back.y()[j-1]-back.y()[j],back.z()[j-1]-back.z()[j],0,nz,ny,-1,0,frame+(j-1)*strip,64,strip);
            }
        });
    }
    static void item(PoseStack s,SubmitNodeCollector c,int light,AvatarRenderState state,PlayerModel model,
                     Catalog.Item item){
        if(state.isFallFlying && (item.slot().equals("wings") || item.slot().equals("back")))return;
        var licensed=LicensedModels.item(item);
        if(item.bone().equals("suit")){
            var bones=new net.minecraft.client.model.geom.ModelPart[]{model.body,model.head,model.rightArm,model.leftArm,model.rightLeg,model.leftLeg};
            for(int k=0;k<bones.length;k++){
                final int channel=k+10;
                s.pushPose();
                bones[k].translateAndRotate(s);
                s.scale(.0625f,-.0625f,.0625f);
                if(channel==10&&licensed!=null){
                    LicensedModels.render(licensed,item,s,c,light,state.ageInTicks);
                    s.popPose();continue;
                }
                c.submitCustomGeometry(s,RenderTypes.entityCutout(Attachments.WHITE),(pose,v)->{
                    Blocks b=new Blocks(pose,v,light);
                    for(float[] a:item.boxes())if(a[7]==channel)
                        b.sculpt(item,a,a[0],a[1],a[2],a[4]);
                });
                s.popPose();
            }
            return;
        }
        s.pushPose();
        (item.bone().equals("head")?model.head:model.body).translateAndRotate(s);
        s.scale(.0625f,-.0625f,.0625f);
        float t=state.ageInTicks;
        if(licensed!=null){LicensedModels.render(licensed,item,s,c,light,t);s.popPose();return;}
        if(item.slot().equals("wings")){
            for(int side:new int[]{-1,1}){
                s.pushPose();
                s.translate(side*2.45f,-2,2.74f);
                s.mulPose(Axis.YP.rotation(-side*(.28f+.22f*(float)Math.sin(.11*t))));
                s.translate(-side*2.45f,2,-2.74f);
                c.submitCustomGeometry(s,RenderTypes.entityCutout(Attachments.WHITE),(pose,v)->{
                    var b=new Blocks(pose,v,light);
                    for(float[] a:item.boxes()) if(a[7]==2*side)
                        b.sculpt(item,a,a[0],a[1],a[2],a[4]);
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
            Blocks b=new Blocks(pose,v,item.slot().equals("aura")?0xf000f0:light);
            for(float[] a:item.boxes()){
                float x=a[0],y=a[1],z=a[2],h=a[4];
                int n=(int)a[7];
                if(n==3)h*=1.1f+.57f*(float)Math.sin(t*1.3+a[0]);
                if(n==4||n==5)y+=.83f*(float)Math.sin(t*.09)+(n==5?.57f*(float)Math.sin(t*.41):0);
                if(n==6){
                    float angle=t*.075f,cos=(float)Math.cos(angle),sin=(float)Math.sin(angle);
                    x=a[0]*cos-a[2]*sin;z=a[0]*sin+a[2]*cos;y+=.6f*(float)Math.sin(t*.1f+a[0]);
                }
                b.sculpt(item,a,x,y,z,h);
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

