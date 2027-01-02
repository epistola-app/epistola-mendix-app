import java.security.MessageDigest
import java.util.HexFormat

plugins {
    `java-library`
    id("com.diffplug.spotless") version "8.12.0"
    id("org.cyclonedx.bom") version "3.6.1"
}

group = "epistola.connector"
version = "0.1.0"

repositories {
    mavenCentral()
    // Epistola's own registry: it also has the pre-releases of client-java, which Maven Central does not.
    // Only what Epistola signed is accepted from it: gradle/verification-metadata.xml.
    maven("https://packages.epistola.app/maven") {
        name = "EpistolaPackages"
        content { includeGroup("app.epistola.contract") }
    }
}

dependencies {
    implementation("app.epistola.contract:client-java:2.2.0-rc.5")
    implementation("com.fasterxml.jackson.core:jackson-databind:2.23.1")
    implementation("org.jsoup:jsoup:1.24.1")
    testImplementation(platform("org.junit:junit-bom:6.1.3"))
    testImplementation("org.junit.jupiter:junit-jupiter")
    testRuntimeOnly("org.junit.platform:junit-platform-launcher")
}

// Mendix 10 and 11 run on Java 21; newer versions may use a newer one.
tasks.withType<JavaCompile> {
    options.release = 21
    options.compilerArgs.addAll(listOf("-Xlint:all", "-Werror"))
}

tasks.test {
    useJUnitPlatform()
    systemProperty("version", version)
    // The module names the same libraries for Mendix; ModuleTest compares.
    systemProperty("libraries", configurations.implementation.get().dependencies.joinToString(" ") { "${it.group}:${it.name}:${it.version}" })
    inputs.file("../module/module.scm")
    testLogging { events("passed", "skipped", "failed") }
    // Only for the test against a running Epistola, which module/test-app.sh runs.
    listOf("EPISTOLA_URL", "EPISTOLA_TENANT", "EPISTOLA_API_KEY", "EPISTOLA_REGISTRY", "EPISTOLA_NAMESPACE", "EPISTOLA_CATALOG").forEach { inputs.property(it, System.getenv(it) ?: "") }
}

// What the module ships, for the scan on vulnerabilities (mise run vulnerabilities).
tasks.cyclonedxDirectBom { includeConfigs = listOf("runtimeClasspath") }

// Mendix downloads the libraries of the module itself, without looking at signatures. So the build of the module compares
// them with what Gradle accepted here.
tasks.register("libraryChecksums") {
    val libraries = configurations.runtimeClasspath.get().incoming.files
    val list = layout.projectDirectory.file("../module/build/libraries.sha256")
    inputs.files(libraries)
    outputs.file(list)
    doLast {
        list.asFile.writeText(
            libraries.sortedBy { it.name }.joinToString("") {
                val digest = MessageDigest.getInstance("SHA-256").digest(it.readBytes())
                "${HexFormat.of().formatHex(digest)}  ${it.name}\n"
            },
        )
    }
}

spotless { java { palantirJavaFormat() } }
