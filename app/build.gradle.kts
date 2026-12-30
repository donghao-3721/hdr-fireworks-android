plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "com.lidonghao.hdrfireworks"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.lidonghao.hdrfireworks"
        minSdk = 24
        targetSdk = 34
        versionCode = 3
        versionName = "1.2.0"
    }

    signingConfigs {
        val ksFile = file("fireworks_signing.p12")
        if (ksFile.exists()) {
            create("fixedDebug") {
                storeFile = ksFile
                storeType = "PKCS12"
                storePassword = System.getenv("KEYSTORE_PASSWORD") ?: "fireworks123456"
                keyAlias = "fireworkskey"
                keyPassword = System.getenv("KEYSTORE_PASSWORD") ?: "fireworks123456"
            }
        }
    }

    buildTypes {
        getByName("debug") {
            val fixed = signingConfigs.findByName("fixedDebug")
            if (fixed != null) {
                signingConfig = fixed
            }
        }
        release {
            isMinifyEnabled = false
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.webkit:webkit:1.11.0")
}
