package app.morn.client;

final class GoldfishMotionTest {
    public static void main(String[] args) {
        if (!GoldfishMotion.sample(0).equals(GoldfishMotion.sample(5)))
            throw new AssertionError("swim loop");
        float min=1, max=-1;
        for(int frame=0;frame<300;frame++){
            var a=GoldfishMotion.sample(frame/60f);
            var b=GoldfishMotion.sample((frame+1)/60f);
            float dx=b.x()-a.x(),dy=b.y()-a.y(),dz=b.z()-a.z();
            float advance=dx*a.rotateX(0,0,-1)+dy*a.rotateY(0,-1)+dz*a.rotateZ(0,0,-1);
            if(advance<.03f || advance>.1f)throw new AssertionError("nose must lead");
            if(a.sway(GoldfishMotion.weight(-3.3f))!=0)throw new AssertionError("head bends");
            float tail=a.sway(GoldfishMotion.weight(3.3f));
            min=Math.min(min,tail);
            max=Math.max(max,tail);
            if(Math.abs(tail)>1.01f || !Float.isFinite(a.slope(.5f)))throw new AssertionError("tail");
        }
        if(max-min<1.95f)throw new AssertionError("missing tail stroke");
    }
}
