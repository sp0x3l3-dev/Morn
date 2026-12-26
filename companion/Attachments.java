package app.morn.client;

import com.mojang.blaze3d.platform.NativeImage;
import com.mojang.blaze3d.vertex.PoseStack;
import com.mojang.math.Axis;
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
    private static int shade(int rgb,float tone) {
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
