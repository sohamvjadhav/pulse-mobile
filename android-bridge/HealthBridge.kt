package com.portlabs.pulse.hc

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import kotlinx.coroutines.runBlocking
import java.time.LocalDate
import java.time.ZoneId

/**
 * The only app-side code the Blood engine needs: a Context, and the read itself, because Health Connect's client API
 * is a Kotlin suspend API. Every number leaves here as a plain Long; nothing is scored or shaped in Kotlin.
 */
class HealthBridge(private val context: Context) {
    fun stepsOn(day: String): Long = runBlocking {
        val client = HealthConnectClient.getOrCreate(context)
        val zone = ZoneId.systemDefault()
        val start = LocalDate.parse(day).atStartOfDay(zone).toInstant()
        val end = start.plusSeconds(86_400)
        val response = client.readRecords(
            ReadRecordsRequest(StepsRecord::class, TimeRangeFilter.between(start, end)),
        )
        response.records.sumOf { it.count }
    }
}
