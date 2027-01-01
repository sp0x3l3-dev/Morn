package app.morn.client;

import com.mojang.blaze3d.vertex.PoseStack;
import java.util.*;
import net.minecraft.client.model.geom.ModelPart;
import net.minecraft.client.model.player.PlayerModel;
import net.minecraft.client.renderer.SubmitNodeCollector;
import net.minecraft.client.renderer.entity.state.AvatarRenderState;
import net.minecraft.client.renderer.rendertype.RenderTypes;

// Public models use a fixed set of bones and effects. Nothing from a peer is interpreted as geometry.
final class OutfitRenderer {
    private record Part(int channel,float[][] boxes) {}
    private static final Map<Catalog.Item,List<Part>> cache=new IdentityHashMap<>();
    private static List<Part> parts(Catalog.Item item){
        var grouped=new TreeMap<Integer,List<float[]>>();
        for(float[] a:item.boxes())grouped.computeIfAbsent((int)a[7],k->new ArrayList<>()).add(a);
        var result=new ArrayList<Part>();
        grouped.forEach((k,boxes)->result.add(new Part(k,boxes.toArray(float[][]::new))));
        return result;
    }
    static int bone(int ch){
        if(ch<=15)return ch-10;
        return ch==19||ch==20?1:0;
    }
    static int rainbow(double angle){
        int r=(int)(166+88*Math.sin(angle));
        int g=(int)(166+88*Math.sin(angle+2.0944));
        int b=(int)(166+88*Math.sin(angle+4.1888));
        return (r<<16)|(g<<8)|b;
    }
    static void render(PoseStack s,SubmitNodeCollector collector,int light,AvatarRenderState state,
                       PlayerModel model,Catalog.Item item){
        boolean still=Morn.wallet!=null&&Morn.wallet.instantMotion;
        float t=still?0:state.ageInTicks/20;
        float walk=still?0:Math.min(1,Math.abs(model.rightLeg.xRot)*1.5f);
        var bones=new ModelPart[]{model.body,model.head,model.rightArm,model.leftArm,model.rightLeg,model.leftLeg};
        for(var part:cache.computeIfAbsent(item,OutfitRenderer::parts)){
            int ch=part.channel();
            if((ch==16||ch==17)&&(state.isFallFlying||CapeWings.equipped(state)))continue;
            s.pushPose();
            bones[bone(ch)].translateAndRotate(s);
            s.scale(.0625f,-.0625f,.0625f);
            if(ch==16||ch==17){
                int side=ch==16?-1:1;
                Locker.hinge(s,side*2.4f,-3,3.5f,0,-side*(.32f+.25f*(float)Math.sin(3.4*t)),0);
            }else if(ch==18){
                Locker.hinge(s,0,-9,2.7f,.075f*(float)Math.sin(3.4*t)+.09f*walk,
                    .23f*(float)Math.sin(2.1*t),.065f*(float)Math.sin(2.7*t));
            }else if(ch==20){
                Locker.hinge(s,-4.8f,10.4f,-2.5f,.12f*(float)Math.sin(3.8*t)-.2f*walk,0,
                    .085f*(float)Math.sin(3*t));
            }else if(ch==21||ch==22){
                Locker.hinge(s,0,-10.6f,3,-.13f-.36f*walk+.07f*(float)Math.sin(3*t+ch),0,0);
            }
            collector.submitCustomGeometry(s,RenderTypes.entityCutout(Attachments.WHITE),(pose,v)->{
                var matte=new Locker.Blocks(pose,v,light);
                var glow=new Locker.Blocks(pose,v,0xf000f0);
                for(float[] a:part.boxes()){
                    float x=a[0],y=a[1],z=a[2],w=a[3],h=a[4],d=a[5];
                    int rgb=(int)a[6],effect=(int)a[9];
                    if(effect==2)rgb=rainbow(t*2.2+x*.43+z*.31);
                    if(effect==3){
                        float phase=(float)((t*1.4+Math.abs(x)*.38)%1);
                        y+=phase*2.6f;x+=.35f*(float)Math.sin(phase*6.28);
                        w*=1-phase*.85f;h*=1-phase*.85f;
                    }
                    if(effect==4){
                        float shift=.18f*(float)Math.sin(10*t+y*1.2+x);
                        y+=shift;h+=shift*.7f;
                    }
                    (effect==0?matte:glow).box(x-w/2,y-h/2,z-d/2,w,h,d,rgb);
                }
            });
            s.popPose();
        }
    }
}
