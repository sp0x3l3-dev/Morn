package app.morn.client;

import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.math.Axis;
import com.mojang.blaze3d.vertex.VertexConsumer;
import java.util.*;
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
    static final Identifier WHITE = Identifier.fromNamespaceAndPath("morn","textures/white.png");
    public Attachments(AvatarRenderer<?> renderer) { super(renderer); }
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
        var player=Minecraft.getInstance().player;
        var wallet=Morn.wallet;
        boolean local=player!=null && state.id==player.getId() && wallet!=null;
        if(local && wallet.hideCosmetics && Catalog.selection<0)return;
        if(local)Locker.submit(stack,collector,light,state,getParentModel(),Catalog.visible());

    }
}

// All dimensions are skin pixels in the parent bone's space. Positive Y is up,
// positive Z is behind the player. A single submission shares light and material.
final class Locker {
    static void wingPose(PoseStack s,AvatarRenderState state,int side){
        s.translate(5f*side/16f,state.isCrouching?3f/16f:0f,.125f);
        s.mulPose(Axis.ZP.rotation(side*state.elytraRotZ));
        s.mulPose(Axis.YP.rotation(side*state.elytraRotY));
        s.mulPose(Axis.XP.rotation(state.elytraRotX));
        s.scale(.0625f,-.0625f,.0625f);
    }
    record Blocks(PoseStack.Pose pose,VertexConsumer vertices,int light,int alpha) implements WingMesh.Sink {
        Blocks(PoseStack.Pose pose,VertexConsumer vertices,int light){this(pose,vertices,light,255);}
        public void vertex(float x,float y,float z,float nx,float ny,float nz,int rgb,float u,float v) {
            vertices.addVertex(pose,x,y,z).setColor((alpha<<24)|(rgb&0xffffff)).setUv(u/64,v/64)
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
    static void submit(PoseStack s,SubmitNodeCollector c,int light,AvatarRenderState state,PlayerModel model,
                       Catalog.Fit fit){
        for(int i:fit.gear())item(s,c,light,state,model,Catalog.ITEMS[i]);
    }
    private static final CapeMotion capeMotion=new CapeMotion();
    private static void cape(PoseStack s, SubmitNodeCollector c,int light,AvatarRenderState state,Catalog.Item item){
        float[] a=item.boxes()[0];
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
        float frame=CapeMotion.frame(state.ageInTicks,count);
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
        if(id>=0)printCape(s,c,light,Catalog.PRINTS[id],mesh,half+.006f,frame,count,false,255);
        else c.submitCustomGeometry(s,RenderTypes.entityCutout(Attachments.WHITE),(pose,v)->{
            Blocks b=new Blocks(pose,v,light);
            for(int j=1;j<=CapeMotion.N;j++){
                float ny=(mesh.y()[j-1]-mesh.y()[j])/CapeMotion.LENGTH;
                float nz=(mesh.z()[j]-mesh.z()[j-1])/CapeMotion.LENGTH;
                b.face(5,back.y()[j],back.z()[j],-10,0,0,0,back.y()[j-1]-back.y()[j],back.z()[j-1]-back.z()[j],0,nz,ny,rgb,0,0,1,1);
            }
        });
        if(id==16)printCape(s,c,0xf000f0,Catalog.PRINTS[17],mesh,half+.018f,frame,count,true,255);
        // The moon follows the same cloth strips. Its single transparent print is
        // full-bright, while the base fabric keeps the world's normal lighting.
        int moon=item.moonGlow()?Catalog.moonAlpha():0;
        if(moon>0)printCape(s,c,0xf000f0,Catalog.VIDAV_MOON,mesh,half+.018f,0,1,true,moon);
    }
    private static void printCape(PoseStack s,SubmitNodeCollector c,int light,Identifier texture,CapeMotion.Mesh mesh,
                                  float offset,float frame,int count,boolean emissive,int alpha){
        var layer=emissive?RenderTypes.entityTranslucentEmissive(texture):RenderTypes.entityCutout(texture);
        var back=mesh.surface(offset);
        c.submitCustomGeometry(s,layer,(pose,v)->{
            Blocks b=new Blocks(pose,v,light,alpha);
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
        if(item.group().equals("Cloaks") && CapeWings.equipped(state))return;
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
        if(Catalog.headPet(item)){
            float seconds=Morn.wallet!=null && Morn.wallet.instantMotion ? 0 : t/20f;
            c.submitCustomGeometry(s,RenderTypes.entityCutout(Attachments.WHITE),(pose,v)->
                FireflyCat.draw(item.customId(),new Blocks(pose,v,light),new Blocks(pose,v,0xf000f0),seconds));
            s.popPose();
            return;
        }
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
            cape(s,c,light,state,item);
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

