package com.alibank.edc.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp

object AliBankColors {
    val CreamCanvas = Color(0xFFFAF9F6)
    val PureWhite = Color(0xFFFFFFFF)
    val SoftSurface = Color(0xFFF4F1EA)
    val HairlineBorder = Color(0xFFDFDAD0)
    val SubtleBorder = Color(0xFFE8E5DF)
    val InkPrimary = Color(0xFF111111)
    val InkSecondary = Color(0xFF666666)
    val InkMuted = Color(0xFF888888)
    val AliGold = Color(0xFFF4B728)
    val AliGoldDark = Color(0xFFB45309)
    val AliGoldSoft = Color(0xFFFEF3C7)
    val EmeraldLive = Color(0xFF059669)
    val EmeraldSoft = Color(0xFFECFDF5)
    val CrimsonVoid = Color(0xFFE11D48)
    val CrimsonSoft = Color(0xFFFFF1F2)
    val SkyInfo = Color(0xFF0284C7)
    val SkySoft = Color(0xFFF0F9FF)
}

private val AliBankLightScheme = lightColorScheme(
    primary = AliBankColors.InkPrimary,
    onPrimary = AliBankColors.PureWhite,
    secondary = AliBankColors.AliGold,
    onSecondary = AliBankColors.InkPrimary,
    tertiary = AliBankColors.EmeraldLive,
    onTertiary = AliBankColors.PureWhite,
    background = AliBankColors.CreamCanvas,
    onBackground = AliBankColors.InkPrimary,
    surface = AliBankColors.PureWhite,
    onSurface = AliBankColors.InkPrimary,
    surfaceVariant = AliBankColors.SoftSurface,
    onSurfaceVariant = AliBankColors.InkSecondary,
    outline = AliBankColors.HairlineBorder,
    error = AliBankColors.CrimsonVoid,
    onError = AliBankColors.PureWhite,
)

private val AliBankTypography = Typography(
    headlineLarge = TextStyle(
        fontFamily = FontFamily.Serif,
        fontWeight = FontWeight.Bold,
        fontSize = 28.sp,
        letterSpacing = (-0.5).sp
    ),
    headlineMedium = TextStyle(
        fontFamily = FontFamily.Serif,
        fontWeight = FontWeight.Bold,
        fontSize = 22.sp,
        letterSpacing = (-0.3).sp
    ),
    titleLarge = TextStyle(
        fontFamily = FontFamily.Serif,
        fontWeight = FontWeight.Bold,
        fontSize = 18.sp
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 15.sp
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 13.sp
    ),
    labelMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 11.sp,
        letterSpacing = 0.5.sp
    )
)

@Composable
fun AliBankEdcTheme(content: @Composable () -> Unit) {
    MaterialTheme(
        colorScheme = AliBankLightScheme,
        typography = AliBankTypography,
        content = content
    )
}
