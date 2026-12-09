package com.janiai.assistant.ui.views

import android.animation.ValueAnimator
import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.DashPathEffect
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RadialGradient
import android.graphics.RectF
import android.graphics.Shader
import android.util.AttributeSet
import android.view.View
import android.view.animation.LinearInterpolator
import kotlin.math.cos
import kotlin.math.sin

private object BlueprintEarthRenderer {
    private val continents: List<List<Pair<Float, Float>>> = listOf(
        // North America
        listOf(
            70f to -162f, 71f to -156f, 69f to -135f, 70f to -118f, 73f to -95f, 68f to -82f,
            62f to -75f, 58f to -64f, 52f to -56f, 47f to -60f, 44f to -66f, 41f to -70f,
            35f to -75f, 26f to -80f, 25f to -82f, 29f to -85f, 29f to -95f, 21f to -97f,
            21f to -87f, 16f to -88f, 14f to -83f, 9f to -79f, 8f to -83f, 14f to -92f,
            19f to -104f, 24f to -107f, 31f to -114f, 23f to -110f, 32f to -117f, 38f to -123f,
            48f to -125f, 58f to -137f, 60f to -149f, 55f to -162f, 63f to -166f, 66f to -166f
        ),
        // Greenland
        listOf(
            78f to -72f, 82f to -32f, 76f to -19f, 70f to -22f, 60f to -44f, 65f to -53f, 73f to -57f
        ),
        // South America
        listOf(
            11f to -75f, 10f to -62f, 6f to -52f, 1f to -49f, -5f to -35f, -13f to -38f,
            -23f to -42f, -34f to -53f, -41f to -64f, -52f to -68f, -55f to -67f, -50f to -75f,
            -38f to -73f, -23f to -70f, -14f to -76f, -5f to -81f, 2f to -79f, 8f to -77f
        ),
        // Europe
        listOf(
            36f to -6f, 37f to -9f, 43f to -9f, 44f to -2f, 48f to -5f, 51f to 2f, 54f to 8f,
            57f to 8f, 55f to 12f, 59f to 5f, 64f to 10f, 70f to 20f, 71f to 28f, 68f to 40f,
            69f to 60f, 58f to 60f, 46f to 48f, 42f to 41f, 41f to 29f, 38f to 24f, 40f to 18f,
            44f to 12f, 43f to 5f, 39f to 0f
        ),
        // UK & Ireland
        listOf(
            50f to -5f, 53f to -3f, 58f to -5f, 58f to -2f, 53f to 1f, 51f to 1f
        ),
        // Africa
        listOf(
            36f to -6f, 37f to 10f, 32f to 15f, 31f to 32f, 22f to 37f, 12f to 44f, 11f to 51f,
            2f to 45f, -6f to 39f, -15f to 40f, -26f to 33f, -34f to 25f, -34f to 18f,
            -22f to 14f, -12f to 14f, -4f to 11f, 4f to 9f, 5f to -4f, 7f to -12f, 15f to -17f,
            24f to -16f, 32f to -9f
        ),
        // Madagascar
        listOf(
            -12f to 49f, -16f to 50f, -25f to 47f, -25f to 44f, -17f to 44f
        ),
        // Asia
        listOf(
            69f to 60f, 73f to 85f, 76f to 105f, 72f to 135f, 69f to 175f, 64f to 178f,
            60f to 165f, 52f to 157f, 59f to 143f, 52f to 141f, 42f to 131f, 38f to 128f,
            35f to 129f, 39f to 121f, 31f to 122f, 23f to 117f, 20f to 107f, 12f to 109f,
            9f to 105f, 13f to 101f, 2f to 103f, 8f to 98f, 16f to 97f, 22f to 91f,
            16f to 81f, 8f to 77f, 19f to 73f, 24f to 67f, 25f to 57f, 26f to 50f,
            14f to 49f, 13f to 44f, 29f to 34f, 36f to 36f, 41f to 29f, 46f to 48f, 58f to 60f
        ),
        // Japan
        listOf(
            31f to 131f, 35f to 137f, 38f to 141f, 44f to 145f, 43f to 140f, 37f to 136f, 33f to 130f
        ),
        // Indonesia
        listOf(
            5f to 95f, -6f to 105f, -8f to 115f, -6f to 114f, 1f to 104f
        ),
        // Australia
        listOf(
            -12f to 131f, -12f to 136f, -15f to 136f, -11f to 142f, -19f to 147f,
            -28f to 153f, -37f to 150f, -38f to 141f, -34f to 135f, -32f to 126f,
            -34f to 115f, -22f to 114f, -16f to 124f
        )
    )

    private val cities = listOf(
        24.86f to 67.0f,
        51.5f to -0.12f,
        40.71f to -74.0f,
        35.68f to 139.7f,
        -33.86f to 151.2f
    )

    private const val DEG2RAD = (Math.PI / 180.0).toFloat()

    private val oceanPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val haloPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val gridPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#3800D8FF")
        style = Paint.Style.STROKE
        strokeWidth = 1.1f
    }
    private val backMapPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#2A00B8FF")
        style = Paint.Style.STROKE
        strokeWidth = 1.2f
    }
    private val landFillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#3000F3FF")
        style = Paint.Style.FILL
    }
    private val landStrokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#00F3FF")
        style = Paint.Style.STROKE
        strokeWidth = 2.1f
    }
    private val rimPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#CC00F3FF")
        style = Paint.Style.STROKE
        strokeWidth = 2.4f
    }
    private val beaconPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#7EF9FF")
        style = Paint.Style.FILL
    }

    private fun project(
        latDeg: Float,
        lonDeg: Float,
        rotDeg: Float,
        tiltRad: Double,
        cx: Float,
        cy: Float,
        radius: Float
    ): Triple<Float, Float, Float> {
        val lat = (latDeg * DEG2RAD).toDouble()
        val dLon = ((lonDeg - rotDeg) * DEG2RAD).toDouble()
        val cosLat = cos(lat)
        val x0 = cosLat * sin(dLon)
        val y0 = sin(lat)
        val z0 = cosLat * cos(dLon)

        val cosT = cos(tiltRad)
        val sinT = sin(tiltRad)
        val y = y0 * cosT - z0 * sinT
        val z = y0 * sinT + z0 * cosT

        return Triple(cx + (x0 * radius).toFloat(), cy - (y * radius).toFloat(), z.toFloat())
    }

    private val reusableClipPath = Path()
    private var cachedCx = -1f
    private var cachedCy = -1f
    private var cachedR = -1f

    fun drawEarth(canvas: Canvas, cx: Float, cy: Float, radius: Float, rotDeg: Float) {
        if (radius <= 2f) return
        val tiltRad = Math.toRadians(18.0)

        if (cachedCx != cx || cachedCy != cy || cachedR != radius) {
            cachedCx = cx
            cachedCy = cy
            cachedR = radius
            haloPaint.shader = RadialGradient(
                cx, cy, radius * 1.28f,
                intArrayOf(
                    Color.parseColor("#3A00F3FF"),
                    Color.parseColor("#14008CFF"),
                    Color.TRANSPARENT
                ),
                floatArrayOf(0.58f, 0.82f, 1f),
                Shader.TileMode.CLAMP
            )
            oceanPaint.shader = RadialGradient(
                cx - radius * 0.34f, cy - radius * 0.34f, radius * 1.35f,
                intArrayOf(
                    Color.parseColor("#0B4B7A"),
                    Color.parseColor("#042447"),
                    Color.parseColor("#010814")
                ),
                floatArrayOf(0f, 0.55f, 1f),
                Shader.TileMode.CLAMP
            )
        }

        // Outer atmosphere halo
        canvas.drawCircle(cx, cy, radius * 1.28f, haloPaint)

        // Clip inside sphere
        reusableClipPath.reset()
        reusableClipPath.addCircle(cx, cy, radius, Path.Direction.CW)
        canvas.save()
        canvas.clipPath(reusableClipPath)

        // 3D ocean daylight-to-night gradient
        canvas.drawCircle(cx, cy, radius, oceanPaint)

        // Latitude rings
        for (lat in -60..60 step 30) {
            val path = Path()
            var started = false
            for (lon in -180..180 step 10) {
                val (px, py, pz) = project(lat.toFloat(), lon.toFloat(), rotDeg, tiltRad, cx, cy, radius)
                if (pz >= -0.05f) {
                    if (!started) {
                        path.moveTo(px, py)
                        started = true
                    } else {
                        path.lineTo(px, py)
                    }
                } else {
                    started = false
                }
            }
            gridPaint.alpha = if (lat == 0) 115 else 65
            canvas.drawPath(path, gridPaint)
        }

        // Longitude meridians
        for (lon in 0 until 360 step 30) {
            val path = Path()
            var started = false
            for (lat in -84..84 step 10) {
                val (px, py, pz) = project(lat.toFloat(), lon.toFloat(), rotDeg, tiltRad, cx, cy, radius)
                if (pz >= -0.05f) {
                    if (!started) {
                        path.moveTo(px, py)
                        started = true
                    } else {
                        path.lineTo(px, py)
                    }
                } else {
                    started = false
                }
            }
            gridPaint.alpha = 55
            canvas.drawPath(path, gridPaint)
        }

        // Back-hemisphere translucent blueprint continents
        for (poly in continents) {
            val path = Path()
            var penDown = false
            for (i in 0..poly.size) {
                val pt = poly[i % poly.size]
                val (px, py, pz) = project(pt.first, pt.second, rotDeg, tiltRad, cx, cy, radius)
                if (pz < 0.02f) {
                    if (!penDown) {
                        path.moveTo(px, py)
                        penDown = true
                    } else {
                        path.lineTo(px, py)
                    }
                } else {
                    penDown = false
                }
            }
            canvas.drawPath(path, backMapPaint)
        }

        // Front-hemisphere continents with blueprint fill & glowing coastline
        for (poly in continents) {
            val subPts = ArrayList<Triple<Float, Float, Float>>(poly.size * 3)
            var anyFront = false
            for (i in poly.indices) {
                val a = poly[i]
                val b = poly[(i + 1) % poly.size]
                for (s in 0 until 3) {
                    val t = s / 3f
                    val lat = a.first + (b.first - a.first) * t
                    val lon = a.second + (b.second - a.second) * t
                    val proj = project(lat, lon, rotDeg, tiltRad, cx, cy, radius)
                    if (proj.third >= -0.02f) anyFront = true
                    subPts.add(proj)
                }
            }
            if (!anyFront || subPts.isEmpty()) continue

            val frontCount = subPts.count { it.third > 0.02f }
            if (frontCount >= 2) {
                val fillPath = Path()
                subPts.forEachIndexed { idx, p ->
                    var fx = p.first
                    var fy = p.second
                    if (p.third < 0f) {
                        val dx = fx - cx
                        val dy = fy - cy
                        val len = kotlin.math.hypot(dx.toDouble(), dy.toDouble()).toFloat()
                        if (len > 0.001f) {
                            fx = cx + (dx / len) * radius
                            fy = cy + (dy / len) * radius
                        }
                    }
                    if (idx == 0) fillPath.moveTo(fx, fy) else fillPath.lineTo(fx, fy)
                }
                fillPath.close()
                canvas.drawPath(fillPath, landFillPaint)
            }

            val strokePath = Path()
            var penDown = false
            for (i in 0..subPts.size) {
                val p = subPts[i % subPts.size]
                if (p.third >= 0f) {
                    if (!penDown) {
                        strokePath.moveTo(p.first, p.second)
                        penDown = true
                    } else {
                        strokePath.lineTo(p.first, p.second)
                    }
                } else {
                    penDown = false
                }
            }
            canvas.drawPath(strokePath, landStrokePaint)
        }

        // Telemetry beacon dots on visible hemisphere
        for ((lat, lon) in cities) {
            val (px, py, pz) = project(lat, lon, rotDeg, tiltRad, cx, cy, radius)
            if (pz > 0.2f) {
                beaconPaint.alpha = (pz * 255).toInt().coerceIn(80, 255)
                canvas.drawCircle(px, py, 3.2f, beaconPaint)
            }
        }

        canvas.restore()

        // Crisp atmospheric horizon edge
        canvas.drawCircle(cx, cy, radius, rimPaint)
    }
}

class RotatingHexView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null
) : View(context, attrs) {

    private var angle = 0f
    private val strokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#00F3FF")
        style = Paint.Style.STROKE
        strokeWidth = 3.5f
    }
    private val innerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#4000F3FF")
        style = Paint.Style.FILL
    }
    private val animator = ValueAnimator.ofFloat(0f, 360f).apply {
        duration = 12000L
        repeatCount = ValueAnimator.INFINITE
        interpolator = LinearInterpolator()
        addUpdateListener {
            angle = it.animatedValue as Float
            invalidate()
        }
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        animator.start()
    }

    override fun onDetachedFromWindow() {
        animator.cancel()
        super.onDetachedFromWindow()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (width <= 0 || height <= 0) return
        val cx = width / 2f
        val cy = height / 2f
        val r = (minOf(width, height) * 0.42f).coerceAtLeast(10f)

        canvas.save()
        canvas.rotate(angle, cx, cy)
        val path = Path()
        for (i in 0 until 6) {
            val rad = Math.toRadians((i * 60).toDouble())
            val x = cx + r * cos(rad).toFloat()
            val y = cy + r * sin(rad).toFloat()
            if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        path.close()
        canvas.drawPath(path, innerPaint)
        canvas.drawPath(path, strokePaint)
        canvas.restore()

        canvas.drawCircle(cx, cy, r * 0.28f, strokePaint)
    }
}

class HoloGlobeView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null
) : View(context, attrs) {

    private var rotDeg = 20f
    private val orbitPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#8800B8FF")
        style = Paint.Style.STROKE
        strokeWidth = 2f
        pathEffect = DashPathEffect(floatArrayOf(10f, 8f), 0f)
    }
    private val basePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#00F3FF")
        style = Paint.Style.FILL
    }
    private val animator = ValueAnimator.ofFloat(0f, 360f).apply {
        duration = 18000L
        repeatCount = ValueAnimator.INFINITE
        interpolator = LinearInterpolator()
        addUpdateListener {
            rotDeg = it.animatedValue as Float
            invalidate()
        }
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        animator.start()
    }

    override fun onDetachedFromWindow() {
        animator.cancel()
        super.onDetachedFromWindow()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (width <= 0 || height <= 0) return
        val cx = width / 2f
        val cy = height * 0.44f
        val r = (minOf(width, height) * 0.34f).coerceAtLeast(16f)

        BlueprintEarthRenderer.drawEarth(canvas, cx, cy, r, rotDeg)

        canvas.save()
        canvas.rotate(-18f, cx, cy)
        canvas.drawOval(cx - r * 1.38f, cy - r * 0.34f, cx + r * 1.38f, cy + r * 0.34f, orbitPaint)
        canvas.restore()

        val baseY = height * 0.88f
        basePaint.shader = LinearGradient(
            cx - r, baseY, cx + r, baseY,
            intArrayOf(Color.TRANSPARENT, Color.parseColor("#00F3FF"), Color.TRANSPARENT),
            floatArrayOf(0f, 0.5f, 1f),
            Shader.TileMode.CLAMP
        )
        canvas.drawRect(cx - r * 1.15f, baseY, cx + r * 1.15f, baseY + 4f, basePaint)
    }
}

class CyberAvatarView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null
) : View(context, attrs) {

    private var rotDeg = 55f

    private data class BlueOrbit(
        val rxScale: Float,
        val ryScale: Float,
        val tiltDeg: Float,
        val speedMult: Float,
        val strokeW: Float,
        val frontColor: Int,
        val backColor: Int,
        val dash: FloatArray,
        val nodes: Int
    )

    private val blueOrbits = listOf(
        BlueOrbit(1.24f, 0.42f, -26f, 1.55f, 1.8f, Color.parseColor("#E038BDF8"), Color.parseColor("#550E74D6"), floatArrayOf(18f, 8f, 5f, 8f), 2),
        BlueOrbit(1.32f, 0.48f, 31f, -1.2f, 2.0f, Color.parseColor("#EA00F3FF"), Color.parseColor("#52008CFF"), floatArrayOf(26f, 10f, 4f, 10f), 3),
        BlueOrbit(1.28f, 0.34f, 73f, 1.9f, 1.5f, Color.parseColor("#D67DD3FC"), Color.parseColor("#481D4ED8"), floatArrayOf(10f, 6f), 2),
        BlueOrbit(1.38f, 0.56f, -55f, -0.85f, 1.4f, Color.parseColor("#C860A5FA"), Color.parseColor("#401E40AF"), floatArrayOf(22f, 12f, 6f, 12f), 1)
    )

    private val orbitLinePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val nodePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val fineRingPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE }
    private val ovalRect = RectF()
    private val ringRect = RectF()

    private val animator = ValueAnimator.ofFloat(0f, 360f).apply {
        duration = 20000L
        repeatCount = ValueAnimator.INFINITE
        interpolator = LinearInterpolator()
        addUpdateListener {
            rotDeg = it.animatedValue as Float
            invalidate()
        }
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        animator.start()
    }

    override fun onDetachedFromWindow() {
        animator.cancel()
        super.onDetachedFromWindow()
    }

    private fun drawOrbitHalf(
        canvas: Canvas,
        cx: Float,
        cy: Float,
        earthR: Float,
        orbit: BlueOrbit,
        frontHalf: Boolean
    ) {
        val rx = earthR * orbit.rxScale
        val ry = earthR * orbit.ryScale
        val phase = rotDeg * orbit.speedMult * 1.4f

        canvas.save()
        canvas.translate(cx, cy)
        canvas.rotate(orbit.tiltDeg)
        ovalRect.set(-rx, -ry, rx, ry)
        orbitLinePaint.color = if (frontHalf) orbit.frontColor else orbit.backColor
        orbitLinePaint.strokeWidth = orbit.strokeW
        orbitLinePaint.pathEffect = DashPathEffect(orbit.dash, -phase)
        canvas.drawArc(ovalRect, if (frontHalf) 0f else 180f, 180f, false, orbitLinePaint)
        orbitLinePaint.pathEffect = null

        val angleRad = Math.toRadians((rotDeg * orbit.speedMult).toDouble())
        for (n in 0 until orbit.nodes) {
            val raw = (angleRad + (n * Math.PI * 2.0) / orbit.nodes) % (Math.PI * 2.0)
            val norm = if (raw < 0) raw + Math.PI * 2.0 else raw
            val isFront = norm in 0.0..Math.PI
            if (isFront != frontHalf) continue

            val nx = (cos(norm) * rx).toFloat()
            val ny = (sin(norm) * ry).toFloat()
            nodePaint.color = if (frontHalf) Color.parseColor("#BAE6FD") else Color.parseColor("#7038BDF8")
            canvas.drawCircle(nx, ny, if (frontHalf) 3.4f else 2.0f, nodePaint)
        }
        canvas.restore()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (width <= 0 || height <= 0) return
        val cx = width / 2f
        val floatOffset = sin(Math.toRadians((rotDeg * 2f).toDouble())).toFloat() * 3.5f
        val cy = height / 2f + floatOffset
        val maxR = (minOf(width, height) * 0.45f).coerceAtLeast(22f)
        val earthR = maxR * 0.67f

        // 1. Rear halves of 3D JARVIS/Ultron-inspired blue rings (behind Earth)
        blueOrbits.forEach { drawOrbitHalf(canvas, cx, cy, earthR, it, frontHalf = false) }

        // 2. Rotating 3D Blueprint Earth Globe
        BlueprintEarthRenderer.drawEarth(canvas, cx, cy, earthR, rotDeg)

        // 3. Front halves of 3D blue rings (wrapping cleanly in front of Earth)
        blueOrbits.forEach { drawOrbitHalf(canvas, cx, cy, earthR, it, frontHalf = true) }

        // 4. Fine concentric perimeter blue energy rings around Earth
        // Tight hairline ring (1.06x)
        canvas.save()
        canvas.rotate(rotDeg * 0.9f, cx, cy)
        fineRingPaint.color = Color.parseColor("#A87DD3FC")
        fineRingPaint.strokeWidth = 1.4f
        fineRingPaint.pathEffect = DashPathEffect(floatArrayOf(16f, 6f, 4f, 6f), 0f)
        canvas.drawCircle(cx, cy, earthR * 1.06f, fineRingPaint)
        canvas.restore()

        // Counter-rotating segmented micro-arcs (1.14x)
        canvas.save()
        canvas.rotate(-rotDeg * 1.35f, cx, cy)
        fineRingPaint.pathEffect = null
        val arcR = earthR * 1.14f
        ringRect.set(cx - arcR, cy - arcR, cx + arcR, cy + arcR)
        for (s in 0 until 6) {
            fineRingPaint.color = if (s % 2 == 0) Color.parseColor("#E000F3FF") else Color.parseColor("#CC3B82F6")
            fineRingPaint.strokeWidth = if (s % 2 == 0) 2.0f else 1.4f
            canvas.drawArc(ringRect, s * 60f + 5f, 40f, false, fineRingPaint)
        }
        canvas.restore()

        // Outer precision JARVIS blue dial + calibration ticks (1.42x)
        val outerR = earthR * 1.42f
        canvas.save()
        canvas.translate(cx, cy)
        canvas.rotate(-rotDeg * 0.38f)
        fineRingPaint.color = Color.parseColor("#D900F3FF")
        fineRingPaint.strokeWidth = 2.1f
        fineRingPaint.pathEffect = DashPathEffect(floatArrayOf(24f, 9f, 5f, 9f), 0f)
        canvas.drawCircle(0f, 0f, outerR, fineRingPaint)
        fineRingPaint.pathEffect = null

        for (deg in 0 until 360 step 15) {
            val a = Math.toRadians(deg.toDouble())
            val isMajor = deg % 90 == 0
            val r0 = outerR - if (isMajor) 6f else 3f
            val r1 = outerR + if (isMajor) 7f else 3.5f
            fineRingPaint.color = if (isMajor) Color.parseColor("#EC7DF9FF") else Color.parseColor("#803B82F6")
            fineRingPaint.strokeWidth = if (isMajor) 2.2f else 1.2f
            canvas.drawLine(
                (cos(a) * r0).toFloat(),
                (sin(a) * r0).toFloat(),
                (cos(a) * r1).toFloat(),
                (sin(a) * r1).toFloat(),
                fineRingPaint
            )
        }
        canvas.restore()
    }
}

class WaveformVisualizerView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null
) : View(context, attrs) {

    private var phase = 0f
    var activeLevel: Float = 0.22f
    private val barPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#00F3FF")
        style = Paint.Style.FILL
    }

    private val animator = ValueAnimator.ofFloat(0f, (Math.PI * 2).toFloat()).apply {
        duration = 1600L
        repeatCount = ValueAnimator.INFINITE
        interpolator = LinearInterpolator()
        addUpdateListener {
            phase = it.animatedValue as Float
            invalidate()
        }
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        animator.start()
    }

    override fun onDetachedFromWindow() {
        animator.cancel()
        super.onDetachedFromWindow()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (width <= 0 || height <= 0) return
        val count = 24
        val spacing = width.toFloat() / count
        val barWidth = (spacing * 0.52f).coerceAtLeast(3f)
        val cy = height / 2f
        val maxH = (height * 0.92f).coerceAtLeast(2f)
        val minH = minOf(6f, maxH)

        for (i in 0 until count) {
            val wave = kotlin.math.abs(sin(phase + i * 0.45f))
            val barH = (height * 0.18f + height * 0.72f * wave * activeLevel).coerceIn(minH, maxH)
            val x = i * spacing + (spacing - barWidth) / 2f
            barPaint.alpha = (130 + (125 * wave)).toInt().coerceIn(90, 255)
            canvas.drawRoundRect(x, cy - barH / 2f, x + barWidth, cy + barH / 2f, 3f, 3f, barPaint)
        }
    }
}

class SparklineView @JvmOverloads constructor(
    context: Context,
    attrs: AttributeSet? = null
) : View(context, attrs) {

    private var shift = 0f
    private val linePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = Color.parseColor("#00F3FF")
        style = Paint.Style.STROKE
        strokeWidth = 3f
    }
    private val sparkPath = Path()
    private val animator = ValueAnimator.ofFloat(0f, (Math.PI * 2).toFloat()).apply {
        duration = 3200L
        repeatCount = ValueAnimator.INFINITE
        interpolator = LinearInterpolator()
        addUpdateListener {
            shift = it.animatedValue as Float
            invalidate()
        }
    }

    override fun onAttachedToWindow() {
        super.onAttachedToWindow()
        animator.start()
    }

    override fun onDetachedFromWindow() {
        animator.cancel()
        super.onDetachedFromWindow()
    }

    override fun onDraw(canvas: Canvas) {
        super.onDraw(canvas)
        if (width <= 0 || height <= 4) return
        val points = 18
        sparkPath.reset()
        val usableH = (height - 8f).coerceAtLeast(2f)
        for (i in 0 until points) {
            val x = (i.toFloat() / (points - 1)) * width
            val norm = 0.5f + 0.35f * sin(shift + i * 0.65f)
            val y = height - (norm * usableH + 4f)
            if (i == 0) sparkPath.moveTo(x, y) else sparkPath.lineTo(x, y)
        }
        canvas.drawPath(sparkPath, linePaint)
    }
}
