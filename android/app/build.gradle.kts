plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "aaa.corex.ai"
    compileSdk = 35

    defaultConfig {
        applicationId = "aaa.corex.ai"
        minSdk = 26
        targetSdk = 35
        versionCode = 1
        versionName = "0.1.0"
        val corexUrl = (project.findProperty("corexUrl") as String?)
            ?: "https://corexai.atifahmed2789.workers.dev"
        buildConfigField("String", "COREX_URL", "\"$corexUrl\"")
    }

    buildFeatures { buildConfig = true }

    buildTypes {
        release { isMinifyEnabled = false }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
}

dependencies {
    // No dependencies: framework APIs only, the app is a thin shell.
}
