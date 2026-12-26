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
        return Morn.wallet!=null && Morn.wallet.banner>0 && Minecraft.getInstance().getUser().getProfileId().equals(id);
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
        boolean gold=local && wallet.horns && wallet.owned(2);
        boolean aurora=local && wallet.wings && wallet.owned(3);
        int crest=gold?3:EARS && look.crest!=3?0:look.crest;
        int plume=aurora?2:EARS?0:look.plume;
        if (local) {
            if(wallet.head!=0 || wallet.pet==1) crest=0;
            if(wallet.back!=0) plume=0;
            Locker.submit(stack,collector,light,state,getParentModel(),wallet);
        }
        if (crest!=0) draw(stack,collector,light,crest,gold?0xffb832:look.tint,0);
        if (plume!=0 && !state.isFallFlying) {
            float flap=.34f+.14f*(float)Math.sin(.11*state.ageInTicks);
            draw(stack,collector,light,3+plume,aurora?0x32eacb:look.tint,flap);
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
    static final int[] DYES={0xf02b69,0x49dffa,0xf58b21,0x38deb0,0x8662ff,0xe2eafa};
    static final int[] INK={0x120f24,0x2a2042,0x4f385f,0xffffff,0xffc353,0xff7943,0xb72138,0xf83489,
        0x7a44d1,0x342e94,0x307de0,0x44dafa,0x2ad89b,0x197e64,0,0};
    static int palette(Morn.Wallet w,int i) {
        return i==14 ? DYES[w.dye] : i==15 ? Attachments.shade(DYES[w.dye],-.52f)&0xffffff : INK[i];
    }
    static String design(Morn.Wallet w) {
        if(w.banner==4 && w.pixels.length()==160) return w.pixels;
        StringBuilder pixel=new StringBuilder(160);
        String[] m={"00000100","10010001","11101111","10100101","10000001","10000001"};
        for(int y=0;y<16;y++) for(int x=0;x<10;x++) {
            int hash=(x*13+y*7+x*y*17)%31;
            int i=(y<2||y==14)?15:0;
            if(w.banner==1) {
                int d=Math.abs(y-11+x/2);
                i=d==0?14:d<3?15:d<5?1:0;
                if(hash<3) i=3;
                if(x>1&&x<6&&y>1&&y<6&&(x-4)*(x-4)+(y-3)*(y-3)>2) i=4;
            } else if(w.banner==2) {
                i=y<3?9:y<5?8:y<7?14:y<9?5:y==9?4:((x+y)%3==0?15:1);
                if(y>=6 && y<=8 && x>=3 && x<=6) i=4;
                if(y>8 && y<13 && (x==4 || x==5)) i=y%2==0?4:5;
                if(y>7+Math.min(x,9-x)*2) i=0;
            } else {
                if(x>=1&&x<=8&&y>=4&&y<10&&m[y-4].charAt(x-1)=='1') i=y==4?3:14;
                if(y==12&&x>2&&x<7) i=15;
            }
            if(y==0||y==15||x==0||x==9) i=y==0||y==15?14:15;
            pixel.append(Character.forDigit(i,16));
        }
        return pixel.toString();
    }
    static void submit(PoseStack s,SubmitNodeCollector c,int light,AvatarRenderState state,
                       PlayerModel model,Morn.Wallet w) {
        float time=state.ageInTicks;
        if(w.head!=0||w.specs!=0||w.pet==1) {
            s.pushPose();
            model.head.translateAndRotate(s);
            s.scale(.0625f,-.0625f,.0625f);
            int head=w.head,pet=w.pet,specs=w.specs;
            c.submitCustomGeometry(s,RenderTypes.entityCutout(Attachments.WHITE),(pose,v)->{
                var b=new Blocks(pose,v,light);
                if(specs!=0) b.glasses(specs);
                if(head!=0) b.crown(head,time,pet==1);
                if(pet==1) b.cat(time);
            });
            s.popPose();
        }
        if (w.pet!=2 && (state.isFallFlying || w.banner==0 && w.back==0)) return;
        s.pushPose();
        model.body.translateAndRotate(s);
        s.scale(.0625f,-.0625f,.0625f);
        if(w.banner!=0 && !state.isFallFlying) {
            s.pushPose();
            s.translate(0,-.2f,2.65f);
            s.rotate(Axis.XP,-Math.min(1.32f,.14f+.01745f*(state.capeLean+state.capeFlap/2)));
            String flat=design(w);
            c.submitCustomGeometry(s,RenderTypes.entityCutout(Attachments.WHITE),(pose,v)->{
                var b=new Blocks(pose,v,light);
                b.box(-5,-16,0,10,16,.4f,0x180f21);
                for(int i=0;i<160;i++){
                    int rgb=palette(w,Character.digit(flat.charAt(i),16));
                    b.face(i%10-5,-1-i/10,.41f,1,0,0,0,1,0,0,0,1,rgb,0,0,0,0);
                }
            });
            s.popPose();
        }
        if(w.back!=0 && !state.isFallFlying) for(int side=-1;side<=1;side+=2) {
            s.pushPose();
            s.translate(side*2.25f,-2.25f,2.1f);
            s.rotate(Axis.YP,-side*(.43f+.17f*(float)Math.sin(time*.09f)));
            s.scale(side,1,1);
            boolean ice=w.back==2;
            c.submitCustomGeometry(s,RenderTypes.entityCutout(Attachments.WHITE),
                (pose,v)->new Blocks(pose,v,light).wing(ice));
            s.popPose();
        }
        if(w.pet==2) {
            s.pushPose();
            s.translate(-11f,-3f+(float)Math.sin(time*.11f)*.8f,1.4f+(float)Math.cos(time*.075f));
            s.rotate(Axis.YP,-.37f+.12f*(float)Math.sin(time*.08f));
            c.submitCustomGeometry(s,RenderTypes.entityCutout(Attachments.WHITE),
                (pose,v)->new Blocks(pose,v,light).sleigh());
            c.submitCustomGeometry(s,RenderTypes.entityCutout(state.skin.body().texturePath()),
                (pose,v)->new Blocks(pose,v,light).mini());
            s.popPose();
        }
        s.popPose();
    }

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
        void glasses(int style) {
            int lens=style==1?0x252541:style==2?0xda4174:0x38aee2;
            int rim=style==2?0xffb655:0x141229;
            box(-1,2.96f,-4.85f,2,.38f,.35f,rim);
            for(int sign:new int[]{-1,1}) {
                float x=sign*2.38f-1.91f;
                box(x,1.55f,-4.9f,3.82f,2.65f,.35f,rim);
                box(x+.33f,1.86f,-4.96f,3.16f,2,.15f,lens);
                box(x+.38f,3.15f,-5,3,.62f,.1f,Attachments.shade(lens,-.35f));
                box(x+.68f,2.7f,-5.08f,.55f,.77f,.12f,0xe3faff);
                box(x+1.23f,3.45f,-5.08f,.51f,.35f,.12f,0x97eaff);
                box(sign*4.31f-.2f,3.4f,-4.73f,.4f,.46f,4.8f,rim);
                box(sign*4.31f-.24f,3.35f,-4.78f,.48f,.56f,.76f,0xffbd68);
            }
        }
        void crown(int type,float t,boolean cat) {
            if(type==2) {
                float y=(cat?14.4f:10)+(float)Math.sin(t*.095f)*.29f;
                for(int i=0;i<24;i++){
                    double a=i*Math.PI/12;
                    box((float)Math.cos(a)*4.9f-.74f,y,(float)Math.sin(a)*4.9f-.74f,
                        1.48f,.45f,1.48f,((i+(int)(t*.24f))%6==0)?0xfff8dc:0xffb52b);
                }
                box(-.4f,y-.65f,-5.68f,.8f,1.74f,.58f,0xffec97);
                return;
            }
            int[] ramp=type==1?new int[]{0x142053,0x214b8b,0x186dad,0x33bedb,0x6bf1f9,0xcff8fe}
                             :new int[]{0x440f28,0x761939,0xb71a41,0xec3250,0xfb7962,0xffcd97};
            for(int side:new int[]{-1,1}) {
                for(int i=0;i<10;i++) {
                    float x=side*(4.08f+2.12f*(float)Math.sin(i*.36f));
                    float size=2.22f-.192f*i;
                    float y=4.7f+i*.84f,z=-.38f+i*.21f;
                    box(x-size/2,y,z-size/2,size,1.18f,size,ramp[(i+1)/2]);
                    if(i==2 || i==5) box(x-size*.54f,y+.23f,z-size*.54f,size*1.08f,.25f,size*1.08f,0xffc565);
                    box(x-.19f,y+.06f,z-size/2-.05f,.32f,.65f,.17f,ramp[Math.min(5,i/2+1)]);
                }
            }
        }
        void cat(float t) {
            int gold=0xe78d3d, cream=0xffe1ae, brown=0xa44b22, black=0x25182a;
            box(-2.22f,8.24f,-1.23f,4.44f,2.24f,4.16f,gold);
            box(-2.36f,8.73f,-3.39f,4.72f,3.36f,3.0f,gold);
            box(-1.53f,8.91f,-3.54f,3.06f,1.17f,.28f,cream);
            box(-.32f,9.65f,-3.7f,.64f,.38f,.19f,0xd34c65);
            for(int i=-1;i<=1;i++) {
                box(i*1.15f-.2f,11.39f,-3.42f,.4f,.76f,3,brown);
                box(-2.28f,9.4f,i+.82f,4.56f,1.16f,.4f,brown);
            }
            for(int side:new int[]{-1,1}){
                float x=side*1.53f;
                box(x-.76f,11.92f,-2.7f,1.52f,1,.93f,gold);
                box(x-.41f,12,-2.75f,.82f,.65f,.12f,0xff9182);
                box(x-.35f,12.9f,-2.6f,.7f,.44f,.8f,brown);
                box(x-.66f,8.2f,-3.18f,1.32f,.73f,1.8f,cream);
                float h=Math.sin(t*.12f)>.97?.14f:.83f;
                box(x-.29f,10.24f,-3.48f,.58f,h,.18f,black);
                if(h>.2f) box(x-.28f,10.76f,-3.53f,.25f,.27f,.08f,0xffffff);
            }
            for(int i=0;i<5;i++)
                box(1+i*.36f*(float)Math.cos(t*.07),8.54f+i*.48f,2.35f,.84f,.68f,.88f,
                    i==4?cream:i%2==0?brown:gold);
        }
        void wing(boolean ice) {
            int[] tone=ice?new int[]{0x112241,0x1d3668,0x2359a2,0x2d96ca,0x67e5fd,0xe0feff}
                :new int[]{0x310d29,0x540f2e,0x891937,0xb81c3c,0xf33e50,0xff9375};
            // Leading bone, membrane, three ribs and scalloped trailing edge.
            int[] upper={0,1,3,5,6,7,8,9,10,9,8,6,4,2,0,-3,-6};
            int[] lower={0,0,0,-1,-3,-5,-3,-2,-3,-6,-8,-6,-6,-7,-9,-10,-11};
            for(int i=0;i<upper.length;i++){
                float z=.19f*i;
                int height=upper[i]-lower[i]+1;
                box(i,lower[i],z,1.06f,height,.49f,tone[1]);
                for(int step=0;step<4;step++) {
                    int y1=lower[i]+height*step/4,y2=lower[i]+height*(step+1)/4;
                    if(y1<y2) box(i,y1,z-.09f,1.01f,y2-y1,.67f,tone[step]);
                }
                box(i-.25f,upper[i]-.81f,z-.5f,1.57f,i<12?2.1f:3.05f,1.54f,tone[3]);
                box(i-.1f,upper[i]+.32f,z-.57f,1.25f,.83f,1.65f,tone[i%4==0?5:4]);
                if(i==5 || i==10 || i==16) {
                    box(i-.12f,lower[i]-.75f,z-.45f,1.18f,height,.99f,tone[2]);
                    box(i+.14f,lower[i]-1.62f,z-.33f,.66f,1.08f,.8f,tone[4]);
                }
            }
            for(int n=0;n<3;n++){
                box(7-n,10+n*.72f,.9f,1.36f,1.2f,1.23f,tone[3+n]);
                box(13+n,1+n,.86f+1.4f,1.4f,1.3f,1.3f,tone[3+n]);
            }
        }
        void sleigh() {
            int cherry=0xab122a, gilt=0xffb231;
            box(-2.8f,-1,-4,5.6f,1,8,0x741024);
            box(-2.8f,0,3,5.6f,3,1,cherry);
            box(-2.8f,0,-4,5.6f,1,1,cherry);
            box(-2.85f,1,-4.05f,5.7f,.46f,1.1f,gilt);
            for(int side:new int[]{-1,1}){
                float x=side*2.56f;
                box(x-.33f,-.36f,-4,.66f,1.5f,8,cherry);
                box(x-.4f,1,-4,.8f,.35f,8,gilt);
                box(x-.45f,.01f,-4,.9f,.52f,.7f,0xfff8bf);
                box(x-.33f,1.18f,1,.66f,1.6f,3,0xd52032);
                box(x-.35f,2.6f,1,.7f,.46f,3.09f,gilt);
                for(int z:new int[]{-2,2}) box(x-.28f,-2.11f,z,.56f,1.68f,.59f,0xd76c1c);
                box(x-.34f,-2.45f,-5,.68f,.48f,9.7f,gilt);
                box(x-.34f,-2.05f,-5.5f,.68f,.69f,.87f,0xffd054);
                box(x-.34f,-1.5f,-5.88f,.68f,.75f,.73f,0xffef99);
            }
        }
        void mini() {
            cube(-1.56f,.24f,-.29f,3.12f,3.68f,1.56f,0xffffff,16,16,8,12,4);
            cube(-2,3.92f,-1.48f,4,4,4,0xffffff,0,0,8,8,8);
            cube(-2.18f,3.74f,-1.66f,4.36f,4.36f,4.36f,0xffffff,32,0,8,8,8);
            for(int side:new int[]{-1,1}) {
                cube(side*1.98f-.47f,1.30f,-.55f,.94f,2.57f,1.45f,0xffffff,side<0?40:32,side<0?16:48,4,12,4);
                cube(side*.8f-.68f,0,-2.89f,1.36f,1.25f,2.67f,0xffffff,side<0?0:16,side<0?16:48,4,12,4);
            }
        }
    }
}
